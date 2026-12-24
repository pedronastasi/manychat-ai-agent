import { describe, expect, it } from 'vitest';
import type { ModelCall, FakeContent } from '../helpers/model.ts';
import { carriesWorkingNotes } from '../../src/agent/guardrails.ts';
import { LangGraphRunner, REWRITE_NOTE } from '../../src/agent/langgraph-runner.ts';
import { buildSystemPrompt } from '../../src/agent/prompt.ts';
import { ActionStage } from '../../src/agent/tools.ts';
import { AgentReplyForModel, NOTES_DESCRIPTION } from '../../src/contracts/agent.ts';
import { RulesSchema } from '../../src/contracts/config.ts';
import type { TenantConfig } from '../../src/config/loader.ts';
import { fixtureTenant, promptText } from '../helpers/conversations.ts';
import { asProspect } from '../helpers/intent.ts';
import { fakeChatModel } from '../helpers/model.ts';

/**
 * specs/001-agent-behavior.md § Working notes never reach the contact. Every
 * reply and note here is invented (C1), and the notes are the shape of the one
 * that reached a contact: a bracketed aside, the format named, mid-message.
 */

const reply = (messages: string[], over: object = {}) => ({
  messages,
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: 'Would you like the syllabus?',
  notes: null,
  ...over,
});

const LEAKED = reply([
  'Both courses start from zero.',
  'The group course runs on Fridays. [Correction? Should the start date go here? Avoid it. JSON.',
]);
const CLEAN = reply(['Both courses start from zero.', 'The group course runs on Fridays.']);

const USAGE = {
  inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 20, text: 20, reasoning: 0 },
};

type Step = { tool: { name: string; input: object } } | { text: object } | { error: Error };

/** A model that answers each call with the next step, at the provider boundary. */
function sequence(steps: Step[]) {
  const calls: ModelCall[] = [];
  const model = fakeChatModel(async (options: ModelCall) => {
    calls.push(options);
    const step = steps[calls.length - 1] ?? steps.at(-1)!;
    if ('error' in step) throw step.error;
    const content: FakeContent[] =
      'tool' in step
        ? [
            {
              type: 'tool-call',
              toolCallId: `call-${calls.length}`,
              toolName: step.tool.name,
              input: JSON.stringify(step.tool.input),
            },
          ]
        : [{ type: 'text', text: JSON.stringify(step.text) }];
    return {
      content,
      finishReason:
        'tool' in step
          ? { unified: 'tool-calls' as const, raw: 'tool_use' }
          : { unified: 'stop' as const, raw: 'end_turn' },
      usage: USAGE,
      warnings: [],
    };
  });
  return { model, calls };
}

function runner(steps: Step[], tenant: TenantConfig = fixtureTenant) {
  const { model, calls } = sequence(steps);
  const agent = new LangGraphRunner({
    model,
    modelSpec: 'mock:demo',
    config: () => tenant,
    maxOutputTokens: 400,
    temperature: 0.3,
  });
  return { agent, calls };
}

describe('working notes are recognised in what the contact reads (specs/001)', () => {
  it('recognises the format named and a bracketed aside', () => {
    expect(carriesWorkingNotes(reply(['Fridays, 5 to 7pm. JSON.']))).toBe(true);
    expect(carriesWorkingNotes(reply(['Fridays. **[Correction?** keep it']))).toBe(true);
    expect(carriesWorkingNotes(reply(['Fridays. [note: check the date]']))).toBe(true);
  });

  it("recognises an aside about the reply's own emoji", () => {
    expect(
      carriesWorkingNotes(reply(['I teach it live. (two emojis? Better replace with one)'])),
    ).toBe(true);
    expect(carriesWorkingNotes(reply(['Fridays. (shouldn’t it be only one emoji?)']))).toBe(true);
    expect(carriesWorkingNotes(reply(['Fridays. [one Emoji is enough']))).toBe(true);
  });

  it('leaves an ordinary aside, and emoji named outside one', () => {
    expect(carriesWorkingNotes(reply(['Fridays (5 to 7pm).']))).toBe(false);
    expect(carriesWorkingNotes(reply(['Sure (any day). Send me an emoji when ready.']))).toBe(
      false,
    );
  });

  it('reads the closing question too', () => {
    expect(carriesWorkingNotes(reply(['Fridays.'], { closing_question: 'Syllabus? JSON' }))).toBe(
      true,
    );
  });

  it("matches the tenant's markers as case-insensitive substrings", () => {
    const draft = reply(['Fridays. we should avoid the date here.']);
    expect(carriesWorkingNotes(draft)).toBe(false);
    expect(carriesWorkingNotes(draft, ['We should'])).toBe(true);
  });

  it('never reads notes, where working notes belong', () => {
    expect(carriesWorkingNotes(reply(['Fridays.'], { notes: '[Correction] JSON' }))).toBe(false);
  });

  it('leaves a clean reply, a lowercase word and an output that is not a reply', () => {
    expect(carriesWorkingNotes(CLEAN)).toBe(false);
    expect(carriesWorkingNotes(reply(['Send us a json file and we will look.']))).toBe(false);
    expect(carriesWorkingNotes('JSON')).toBe(false);
  });

  it('defaults the tenant list to none', () => {
    const rules = RulesSchema.parse({
      messages: { acknowledgement: 'One moment.', escalation: 'A person will reply.' },
      budget: {},
      rateLimit: {},
    });
    expect(rules.workingNoteMarkers).toEqual([]);
  });
});

describe('a draft carrying working notes is written again, once (specs/001)', () => {
  it('sends the rewrite, and records both the draft and the rewrite', async () => {
    const { agent, calls } = runner([{ text: LEAKED }, { text: CLEAN }]);
    const result = await agent.run({ text: 'I am starting from zero', history: [] });
    expect(result.reply.escalate).toBe(false);
    expect(result.reply.messages).toEqual([...CLEAN.messages, CLEAN.closing_question]);
    expect(result.interventions).toEqual(
      expect.arrayContaining(['working_notes_detected', 'working_notes_rewritten']),
    );
    expect(calls).toHaveLength(2);
    expect(result.usage.outputTokens).toBe(40);
  });

  it('asks for the rewrite with no tools, and quotes nothing from the draft', async () => {
    const { agent, calls } = runner([{ text: LEAKED }, { text: CLEAN }]);
    await agent.run({ text: 'I am starting from zero', history: [] });
    const rewrite = calls[1]!;
    expect(rewrite.tools ?? []).toEqual([]);
    expect(promptText(rewrite)).toContain(REWRITE_NOTE);
    expect(promptText(rewrite)).not.toContain('Correction');
  });

  it('keeps what the turn staged, and stages nothing twice', async () => {
    const stage = new ActionStage();
    const { agent, calls } = runner([
      { tool: { name: 'add_tag', input: { tag: 'interested_foundation' } } },
      { text: LEAKED },
      { text: CLEAN },
    ]);
    const result = await agent.run({
      text: 'I am starting from zero',
      history: [],
      stage,
      contact: asProspect(),
    });
    expect(result.reply.escalate).toBe(false);
    expect(stage.staged.filter(action => action.tool === 'add_tag')).toHaveLength(1);
    expect(calls).toHaveLength(3);
    expect(calls[2]!.tools ?? []).toEqual([]);
  });

  it('hands off when the rewrite carries working notes too (C6)', async () => {
    const { agent } = runner([{ text: LEAKED }, { text: LEAKED }]);
    const result = await agent.run({ text: 'I am starting from zero', history: [] });
    expect(result.reply.escalate).toBe(true);
    expect(result.reply.messages.join(' ')).not.toContain('Correction');
    expect(result.escalatedBy).toBe('leak');
    expect(result.interventions).toEqual(['working_notes_detected', 'working_notes_handed_off']);
  });

  it("hands off with the tenant's own marker, and leaves it alone without it", async () => {
    const draft = reply(['Fridays. We should leave the date out.']);
    const tenant = {
      ...fixtureTenant,
      rules: { ...fixtureTenant.rules, workingNoteMarkers: ['we should'] },
    };
    expect(
      (await runner([{ text: draft }], tenant).agent.run({ text: 'hi', history: [] })).reply
        .escalate,
    ).toBe(true);
    const plain = await runner([{ text: draft }]).agent.run({ text: 'hi', history: [] });
    expect(plain.reply.escalate).toBe(false);
    expect(plain.interventions).not.toContain('working_notes_detected');
  });

  it('hands off when the rewrite fails (C6)', async () => {
    const { agent } = runner([{ text: LEAKED }, { error: new Error('provider down') }]);
    const result = await agent.run({ text: 'I am starting from zero', history: [] });
    expect(result.reply.escalate).toBe(true);
    expect(result.escalatedBy).toBe('leak');
  });

  it('rethrows an abort during the rewrite, as it does during the draft (C7)', async () => {
    const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const { agent } = runner([{ text: LEAKED }, { error: aborted }]);
    await expect(agent.run({ text: 'I am starting from zero', history: [] })).rejects.toThrow(
      'aborted',
    );
  });
});

/**
 * specs/001-agent-behavior.md § English is a note where the tenant does not
 * write it. The check counts listed words, so a reply without them stands for
 * one in the tenant's language, and the file stays in English (C9).
 */
const PLAIN = 'Every class starts at zero';
const NOTE = 'Wait need the correct detail, where from';
const plainReply = (messages: string[], closing = 'Syllabus now?') =>
  reply(messages, { closing_question: closing });
const spanishTenant = { replyLanguages: ['es'], offeringNames: ['What We Need and Where'] };

describe('English is a note where the tenant does not write it (specs/001 V7 V8 V9 V11)', () => {
  it('V7: recognises one in parentheses, in brackets, in neither, and in the question', () => {
    for (const text of [`${PLAIN}. (${NOTE})`, `${PLAIN}. [${NOTE}`, `${PLAIN}. ${NOTE}.`]) {
      expect(carriesWorkingNotes(plainReply([text]), [], spanishTenant)).toBe(true);
    }
    expect(carriesWorkingNotes(plainReply([PLAIN], `Syllabus? ${NOTE}`), [], spanishTenant)).toBe(
      true,
    );
  });

  it('V8: leaves an offering name, whatever its case', () => {
    expect(
      carriesWorkingNotes(plainReply([`${PLAIN} *WHAT we need and where*.`]), [], spanishTenant),
    ).toBe(false);
    // The name is what is ignored, not the words in it.
    expect(
      carriesWorkingNotes(plainReply([`${PLAIN} *What we need and where*.`]), [], {
        ...spanishTenant,
        offeringNames: [],
      }),
    ).toBe(true);
  });

  it('V8: removes the longer of two offering names that overlap', () => {
    const offeringNames = ['Nails', 'Nails and What We Need'];
    expect(
      carriesWorkingNotes(plainReply([`${PLAIN}: Nails and What We Need.`]), [], {
        ...spanishTenant,
        offeringNames,
      }),
    ).toBe(false);
  });

  it('V8: leaves a link in English, and still ends the sentence it is in', () => {
    const link = 'https://example.com/what-we-need-and-where';
    expect(carriesWorkingNotes(plainReply([`${PLAIN}: ${link}`]), [], spanishTenant)).toBe(false);
    expect(
      carriesWorkingNotes(plainReply([`The and ${link}. Which class`]), [], spanishTenant),
    ).toBe(false);
  });

  it('V8: leaves two listed words in a sentence, and one repeated', () => {
    expect(carriesWorkingNotes(plainReply([`${PLAIN} the and`]), [], spanishTenant)).toBe(false);
    expect(carriesWorkingNotes(plainReply([`${PLAIN} the the the`]), [], spanishTenant)).toBe(
      false,
    );
    // Three, but no sentence has them all.
    expect(
      carriesWorkingNotes(plainReply([`${PLAIN} the and.\nWhere next?`]), [], spanishTenant),
    ).toBe(false);
  });

  it('V9: is off with no languages, or with English among them', () => {
    const draft = plainReply([`${PLAIN}. (${NOTE})`]);
    expect(carriesWorkingNotes(draft)).toBe(false);
    for (const replyLanguages of [[], ['en'], ['es', 'en-GB'], ['EN'], ['eng']]) {
      expect(carriesWorkingNotes(draft, [], { ...spanishTenant, replyLanguages })).toBe(false);
    }
  });

  it('V9, V11: defaults to no languages, and refuses what is not a language tag', () => {
    const parse = (rules: object) =>
      RulesSchema.safeParse({
        messages: { acknowledgement: 'One moment.', escalation: 'A person will reply.' },
        budget: {},
        rateLimit: {},
        ...rules,
      });
    expect(parse({}).data?.replyLanguages).toEqual([]);
    expect(parse({ replyLanguages: ['es', 'pt-BR'] }).success).toBe(true);
    for (const tag of ['', 'english', 'Spanish', 'es_AR', 'es-']) {
      expect(parse({ replyLanguages: [tag] }).success).toBe(false);
    }
  });
});

describe('a draft with an English note is written again, once (specs/001 V7 V8 V10)', () => {
  const tenant: TenantConfig = {
    ...fixtureTenant,
    rules: { ...fixtureTenant.rules, replyLanguages: ['es'] },
  };
  const leaked = plainReply([`${PLAIN}. (${NOTE})`]);

  it('V7: sends the rewrite', async () => {
    const { agent, calls } = runner([{ text: leaked }, { text: plainReply([PLAIN]) }], tenant);
    const result = await agent.run({ text: 'hi', history: [] });
    expect(result.reply.messages).toEqual([PLAIN, 'Syllabus now?']);
    expect(result.interventions).toEqual(['working_notes_detected', 'working_notes_rewritten']);
    expect(calls).toHaveLength(2);
  });

  it("V8: takes the names from the tenant's catalogue", async () => {
    const [first, ...rest] = fixtureTenant.catalog.offerings;
    const named: TenantConfig = {
      ...tenant,
      catalog: {
        ...tenant.catalog,
        offerings: [{ ...first!, name: 'What We Need and Where' }, ...rest],
      },
    };
    const draft = plainReply([`${PLAIN} *What We Need and Where*.`]);
    const { agent, calls } = runner([{ text: draft }], named);
    const result = await agent.run({ text: 'hi', history: [] });
    expect(result.interventions).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it('V10: hands off when the rewrite carries one too (C6)', async () => {
    const { agent, calls } = runner([{ text: leaked }], tenant);
    const result = await agent.run({ text: 'hi', history: [] });
    expect(result.reply.escalate).toBe(true);
    expect(result.escalatedBy).toBe('leak');
    expect(result.interventions).toEqual(['working_notes_detected', 'working_notes_handed_off']);
    expect(calls).toHaveLength(2);
  });
});

describe('notes are where the model weighs a rule (specs/001)', () => {
  it('asks for notes in the schema and in the prompt, in the same words', () => {
    expect(Object.keys(AgentReplyForModel.shape)).toContain('notes');
    const { staticPrefix } = buildSystemPrompt(
      fixtureTenant.persona,
      fixtureTenant.catalog,
      fixtureTenant.rules,
    );
    expect(staticPrefix).toContain(NOTES_DESCRIPTION);
  });

  it('never sends notes, and accepts a reply written without them', async () => {
    const withNotes = await runner([
      { text: reply(['Fridays.'], { notes: 'The date is not asked for yet.' }) },
    ]).agent.run({ text: 'hi', history: [] });
    expect(withNotes.reply.messages.join(' ')).not.toContain('not asked for');
    expect(withNotes.interventions).not.toContain('working_notes_detected');

    const without: Record<string, unknown> = reply(['Fridays.']);
    delete without.notes;
    const older = await runner([{ text: without }]).agent.run({ text: 'hi', history: [] });
    expect(older.reply.escalate).toBe(false);
  });

  it('strips a notes field written into a message, as any reply field (specs/001)', async () => {
    const result = await runner([
      { text: reply(['Fridays, 5 to 7pm.\nnotes: date left out']) },
    ]).agent.run({ text: 'hi', history: [] });
    expect(result.reply.messages[0]).toBe('Fridays, 5 to 7pm.');
    expect(result.interventions).toContain('field_echo_stripped');
  });
});
