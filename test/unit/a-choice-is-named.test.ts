import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import type { AgentTurnInput, HistoryTurn } from '../../src/agent/runner.ts';
import { ActionStage, MAX_ACTIONS_PER_TURN } from '../../src/agent/tools.ts';
import type { ContactActions } from '../../src/agent/tools.ts';
import { ConfigError, ConfigStore, loadTenantConfig } from '../../src/config/loader.ts';
import { isNamed } from '../../src/contracts/config/named-by.ts';
import { ToolsSchema } from '../../src/contracts/config.ts';
import type { Tools } from '../../src/contracts/config.ts';
import type { AnyReadTool } from '../../src/plugins/api.ts';
import { Plugins } from '../../src/plugins/plugins.ts';
import { PluginReads } from '../../src/plugins/reads.ts';
import { fakeChatModel } from '../helpers/model.ts';
import type { FakeContent, ModelCall } from '../helpers/model.ts';

/**
 * specs/060-a-choice-is-recorded-only-when-the-chat-shows-it.md § Verification,
 * through the real runner and tools. The demo tenant with invented terms; the
 * requests and events of V4 are in test/integration.
 */

const FIXTURE = 'test/fixtures/config-steps';
const tenant = loadTenantConfig(FIXTURE);

const COURSE_TERMS = {
  foundation: ['foundation', 'beginners course'],
  advanced: ['advanced', '/courses/next-level'],
  'weekend-intensive': ['weekend intensive', '/courses/two-days'],
};
const SCHEDULE_TERMS = { weekday_evenings: ['evenings', 'after work'], weekends: ['weekends'] };

/** The demo tools with `namedBy` on the offering and on a plain field. */
function named(extra: { switchable?: boolean } = {}): Tools {
  return ToolsSchema.parse({
    ...tenant.tools!,
    fields: tenant.tools!.fields.map(field => {
      if (field.id === 'course') return { ...field, ...extra, namedBy: COURSE_TERMS };
      if (field.id === 'preferred_schedule') return { ...field, namedBy: SCHEDULE_TERMS };
      return field;
    }),
  });
}

const PROSPECT: ContactActions = { sentFlows: new Set(), intent: 'prospect' };
const contact = (text: string): HistoryTurn => ({ role: 'user', text });
const agent = (text: string): HistoryTurn => ({ role: 'agent', text });

type Call = [tool: string, input: Record<string, unknown>];
const course = (value: string): Call => ['set_field', { field: 'course', value }];
const schedule = (value: string): Call => ['set_field', { field: 'preferred_schedule', value }];

interface Turn extends Partial<AgentTurnInput> {
  /** One entry per step of the loop. */
  steps: Call[][];
  tools?: Tools;
  plugins?: Plugins;
}

/** Runs one turn whose model makes `steps`, and returns what each call answered. */
async function run({ steps, tools = named(), plugins, ...input }: Turn) {
  const calls: ModelCall[] = [];
  const lines: { fields: object; message: string }[] = [];
  const model = fakeChatModel(call => {
    calls.push(call);
    const step = steps[calls.length - 1];
    const content: FakeContent[] = step
      ? step.map(([toolName, args], index) => ({
          type: 'tool-call',
          toolCallId: `call-${calls.length}-${index}`,
          toolName,
          input: args,
        }))
      : [
          {
            type: 'text',
            text: JSON.stringify({
              messages: ['Happy to help.'],
              escalate: false,
              escalation_reason: null,
              confidence: 0.9,
              closing_question: null,
              notes: null,
            }),
          },
        ];
    return { content };
  });
  const runner = new LangGraphRunner({
    model,
    modelSpec: 'mock:demo',
    config: () => ({ ...tenant, tools }),
    maxOutputTokens: 500,
    temperature: 0,
    plugins,
  });
  const stage = new ActionStage();
  const result = await runner.run({
    text: 'hello',
    history: [],
    contact: PROSPECT,
    stage,
    logger: { info: (fields, message) => lines.push({ fields, message }) },
    ...input,
  });
  const answers = calls
    .at(-1)!
    .messages.filter(message => message.type === 'tool')
    .map(message => JSON.parse(String(message.content)) as Record<string, unknown>);
  return { result, stage, answers, calls, lines };
}

const NOT_NAMED = { staged: false, reason: 'not_named' };

describe('a field without namedBy accepts every write it accepts today (specs/060 V1)', () => {
  it('stages an offering and a plain field that nothing named', async () => {
    const { answers, stage, lines } = await run({
      tools: tenant.tools!,
      steps: [[course('foundation'), schedule('weekends')]],
    });
    expect(answers).toEqual([
      expect.objectContaining({ staged: true }),
      expect.objectContaining({ staged: true }),
    ]);
    expect(stage.staged).toHaveLength(2);
    expect(lines).toEqual([]);
  });

  it('stages an unnamed value of a field that lists nothing beside one that does', async () => {
    const { answers } = await run({
      steps: [[['set_field', { field: 'prior_experience', value: 'none' }]]],
    });
    expect(answers[0]).toMatchObject({ staged: true });
  });

  it('says nothing of not_named to a tenant that lists no terms', async () => {
    const description = async (tools: Tools) =>
      (await run({ tools, steps: [] })).calls[0]!.tools!.find(tool => tool.name === 'set_field')!
        .description;
    expect(await description(tenant.tools!)).not.toContain('not_named');
    expect(await description(named())).toContain('not_named');
  });
});

describe('a write is staged when the contact, or the message they answer, named it (specs/060 V2)', () => {
  it.each<[string, Partial<AgentTurnInput>]>([
    ['the current message', { text: 'The foundation one, please' }],
    [
      'an earlier message of the contact’s',
      {
        text: 'how much is it?',
        history: [
          contact('I saw the beginners course'),
          agent('Lovely.'),
          contact('sorry, was busy'),
          agent('No problem.'),
        ],
      },
    ],
    [
      'an earlier bubble of the same burst',
      { text: 'please', history: [agent('Hi!'), contact('foundation')] },
    ],
    [
      'the agent’s last turn, in its first message',
      {
        text: 'yes',
        history: [agent('The Foundation Course starts from zero.\nShall I tell you more?')],
      },
    ],
    [
      'the agent’s last turn, behind a burst',
      {
        text: 'please',
        history: [agent('Is it the foundation course you want?'), contact('yes')],
      },
    ],
  ])('accepts it from %s', async (_name, input) => {
    const { answers, stage } = await run({ ...input, steps: [[course('foundation')]] });
    expect(answers[0]).toMatchObject({ staged: true });
    expect(stage.staged).toMatchObject([{ tool: 'set_field', id: 'course', value: 'foundation' }]);
  });

  it('accepts a value of a field that is not the offering', async () => {
    const { answers } = await run({
      text: 'only after work',
      steps: [[schedule('weekday_evenings')]],
    });
    expect(answers[0]).toMatchObject({ staged: true });
  });

  it('accepts on a follow-up what the contact named, or answered', async () => {
    const nudge = { since: new Date('2026-01-15T10:00:00Z') };
    const said = await run({
      text: '',
      nudge,
      history: [contact('the foundation one'), agent('Good choice.')],
      steps: [[course('foundation')]],
    });
    expect(said.answers[0]).toMatchObject({ staged: true });
    const answered = await run({
      text: '',
      nudge,
      history: [agent('The foundation course?'), contact('yes'), agent('Good choice.')],
      steps: [[course('foundation')]],
    });
    expect(answered.answers[0]).toMatchObject({ staged: true });
  });
});

describe('a write nothing named is refused (specs/060 V3)', () => {
  it.each<[string, Partial<AgentTurnInput>]>([
    ['the term is nowhere', { text: 'how much is it?' }],
    [
      'only an older agent message has it',
      {
        text: 'ok',
        history: [
          agent('There is the foundation course, among others.'),
          contact('hm'),
          agent('What would you like to learn?'),
        ],
      },
    ],
    ['the term belongs to another value', { text: 'the advanced one' }],
    [
      'only the server’s note of a flow it sent has it',
      {
        text: 'ok',
        history: [
          {
            role: 'agent',
            text: 'Here you go.',
            actions: [{ tool: 'send_flow', id: 'foundation_brochure', status: 'performed' }],
          },
        ],
      },
    ],
    [
      'a follow-up has only an agent message the contact never answered',
      {
        text: '',
        nudge: { since: new Date('2026-01-15T10:00:00Z') },
        history: [contact('hi'), agent('There is the foundation course, among others.')],
      },
    ],
  ])('refuses it when %s', async (_name, input) => {
    const { answers, stage } = await run({ ...input, steps: [[course('foundation')]] });
    expect(answers).toEqual([NOT_NAMED]);
    expect(stage.staged).toEqual([]);
  });

  it('refuses it when only a page read on this turn has it', async () => {
    const tool: AnyReadTool = {
      name: 'page_lookup',
      description: 'An invented public lookup.',
      parameters: {},
      result: { title: { type: 'text', maxLength: 80 } },
      read: () => ({ title: 'The foundation course' }),
    };
    const { answers, stage } = await run({
      text: 'I saw this page',
      plugins: new Plugins([{ plugin: 'example-pages', tool }], ['example-pages']),
      pluginReads: new PluginReads({
        subscriberId: '5550000000060',
        logger: { info: () => {}, warn: () => {}, error: () => {} },
      }),
      steps: [[['page_lookup', {}]], [course('foundation')]],
    });
    expect(JSON.stringify(answers[0])).toContain('The foundation course');
    expect(answers[1]).toEqual(NOT_NAMED);
    expect(stage.staged).toEqual([]);
  });
});

describe('a refused write changes nothing else (specs/060 V4)', () => {
  it('takes no slot of the cap', async () => {
    const refused = Array.from({ length: MAX_ACTIONS_PER_TURN }, () => course('foundation'));
    const { answers, stage } = await run({
      text: 'on weekends',
      steps: [[...refused, schedule('weekends')]],
    });
    expect(answers.slice(0, -1)).toEqual(refused.map(() => NOT_NAMED));
    expect(answers.at(-1)).toMatchObject({ staged: true });
    expect(stage.dropped).toEqual([]);
  });

  it('opens no flow and leaves its step open, which an accepted write finishes', async () => {
    const refused = await run({ steps: [[course('foundation')]] });
    expect(refused.answers[0]).not.toHaveProperty('flowsAvailable');
    expect(refused.answers[0]).not.toHaveProperty('nextStep');
    expect(refused.result.step).toBe('choose_course');

    const accepted = await run({ text: 'foundation', steps: [[course('foundation')]] });
    expect(accepted.answers[0]).toMatchObject({ nextStep: { id: 'brochure' } });
    expect(accepted.result.step).toBe('brochure');
  });
});

describe('the offering the contact already has is always accepted (specs/060 V5)', () => {
  it('stages the same offering with nothing naming it, and refuses another', async () => {
    const { answers } = await run({
      contact: { ...PROSPECT, offering: 'foundation' },
      steps: [[course('foundation'), course('advanced')]],
    });
    expect(answers[0]).toMatchObject({ staged: true });
    expect(answers[1]).toEqual(NOT_NAMED);
  });

  it('refuses the same repeat on another field', async () => {
    const { answers } = await run({
      contact: { ...PROSPECT, writtenFields: new Set(['preferred_schedule']) },
      steps: [[schedule('weekends')]],
    });
    expect(answers).toEqual([NOT_NAMED]);
  });
});

describe('how a term is matched (specs/060 V6)', () => {
  it.each([
    ['case', 'INTENSIVE please', 'Intensive'],
    ['accents in the text', 'the café', 'cafe'],
    ['accents in the term', 'the cafe', 'Café'],
    ['a decomposed accent', 'cafe\u0301', 'café'],
    ['percent-encoding', 'https://example.com/?u=%2Fcourses%2Ftwo-days', '/courses/two-days'],
    ['percent-encoded accents', 'https://example.com/caf%C3%A9', 'café'],
    ['white space', 'two\n  days\u00a0course', 'two days course'],
    ['a longer slug', '/courses/intensive-2027', 'intensive'],
    ['a slash after a host name', 'https://example.com/courses/two-days', '/courses/two-days'],
    ['a second place, after a longer word', 'intensively, the intensive', 'intensive'],
    ['punctuation in the term', 'the c++ (basic) one', 'c++ (basic)'],
    ['a stray percent sign', '100% the intensive %E9%zz', 'intensive'],
  ])('is not prevented by %s', (_name, text, term) => {
    expect(isNamed([term], [text])).toBe(true);
  });

  it.each([
    ['ends inside a longer word', 'intensively', 'intensive'],
    ['starts inside a longer word', 'superintensive', 'intensive'],
    ['is followed by a digit', 'level10', 'level1'],
    ['ends inside a longer slug', 'https://example.com/courses/two-days2', '/courses/two-days'],
    ['is followed by a letter outside the basic plane', 'intensive\u{1d5ba}', 'intensive'],
    ['is a letter whose voicing mark differs', '\u304c', '\u304b'],
  ])('does not match a term that %s', (_name, text, term) => {
    expect(isNamed([term], [text])).toBe(false);
  });
});

describe('namedBy is checked at load (specs/060 V7)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'agent-named-by-'));
    cpSync(FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function write(id: string, namedBy: unknown) {
    const raw = JSON.parse(readFileSync(join(FIXTURE, 'tools.json'), 'utf8')) as {
      fields: Record<string, unknown>[];
    };
    raw.fields.find(field => field.id === id)!.namedBy = namedBy;
    writeFileSync(join(dir, 'tools.json'), JSON.stringify(raw));
  }

  it('loads a complete list', () => {
    write('course', COURSE_TERMS);
    const field = loadTenantConfig(dir).tools!.fields.find(entry => entry.id === 'course');
    expect(field!.namedBy).toEqual(COURSE_TERMS);
  });

  const incomplete = {
    advanced: COURSE_TERMS.advanced,
    'weekend-intensive': COURSE_TERMS['weekend-intensive'],
  };
  it.each<[string, string, unknown, RegExp]>([
    [
      'the funnel field',
      'funnel_stage',
      { new: ['new'] },
      /'funnel_stage' is marked "funnel" or "intent"/,
    ],
    [
      'the intent field',
      'intent',
      { not_prospect: ['no'], prospect: ['yes'] },
      /'intent' is marked "funnel" or "intent"/,
    ],
    [
      'a value with no entry',
      'course',
      incomplete,
      /'course' has no "namedBy" term for its value 'foundation'/,
    ],
    [
      'an empty entry',
      'course',
      { ...COURSE_TERMS, foundation: [] },
      /'course' has no "namedBy" term for its value 'foundation'/,
    ],
    [
      'a key that is no value',
      'course',
      { ...COURSE_TERMS, masterclass: ['masterclass'] },
      /'course' has "namedBy" for 'masterclass'/,
    ],
    [
      'an empty term',
      'course',
      { ...COURSE_TERMS, foundation: ['foundation', ''] },
      /'course' has a blank "namedBy" term for 'foundation'/,
    ],
    [
      'a blank term, as it is compared',
      'course',
      { ...COURSE_TERMS, foundation: [' %20 '] },
      /'course' has a blank "namedBy" term for 'foundation'/,
    ],
    [
      'one term under two values, as they are compared',
      'course',
      { ...COURSE_TERMS, advanced: ['  Beginners  Coursé '] },
      /'course' has the "namedBy" term .* for 'foundation' and 'advanced'/,
    ],
  ])('refuses %s', (_name, id, namedBy, message) => {
    write(id, namedBy);
    expect(() => loadTenantConfig(dir)).toThrow(ConfigError);
    expect(() => loadTenantConfig(dir)).toThrow(message);
  });

  it('keeps the previous config on a reload that fails (C3)', () => {
    write('course', COURSE_TERMS);
    const store = new ConfigStore(dir);
    const before = store.get();
    write('course', incomplete);
    expect(store.reload().ok).toBe(false);
    expect(store.get()).toBe(before);
  });
});

describe('the rules already there come first (specs/060 V8)', () => {
  it('refuses a locked offering although it is named', async () => {
    const at = { ...PROSPECT, offering: 'foundation', funnelStage: 'offered' };
    const turn = { text: 'the advanced one', contact: at, steps: [[course('advanced')]] };
    expect((await run(turn)).answers).toEqual([{ staged: false }]);
    expect((await run({ ...turn, tools: named({ switchable: true }) })).answers[0]).toMatchObject({
      staged: true,
    });
  });

  it('answers not_prospect to a contact who is not one, named or not', async () => {
    const { answers, lines } = await run({
      text: 'the foundation one',
      contact: { sentFlows: new Set() },
      steps: [[course('foundation'), course('advanced')]],
    });
    const refused = { staged: false, reason: 'not_prospect' };
    expect(answers).toEqual([refused, refused]);
    // Refused by the gate before anything looked for the name (specs/012 V11).
    expect(lines.map(line => line.message)).toEqual(['tool call refused', 'tool call refused']);
  });
});

describe('a refusal is logged without the contact’s words (specs/060 V9)', () => {
  it('logs the field id and the value, and nothing else', async () => {
    const { lines } = await run({
      text: 'my name is Example Person',
      steps: [[course('foundation')]],
    });
    expect(lines).toEqual([
      {
        fields: { tool: 'set_field', field: 'course', value: 'foundation' },
        message: 'field value not named',
      },
    ]);
  });

  it('never shows the model the terms', async () => {
    const { calls } = await run({ steps: [[course('foundation')]] });
    const seen = JSON.stringify(calls);
    for (const term of ['/courses/two-days', '/courses/next-level', 'after work', 'namedBy']) {
      expect(seen).not.toContain(term);
    }
  });
});
