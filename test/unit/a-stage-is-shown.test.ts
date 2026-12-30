import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FlowSends } from '../../src/agent/flows.ts';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import type { AgentTurnInput, HistoryTurn } from '../../src/agent/runner.ts';
import { ActionStage, MAX_ACTIONS_PER_TURN } from '../../src/agent/tools.ts';
import type { ContactActions } from '../../src/agent/tools.ts';
import { ConfigError, ConfigStore, loadTenantConfig } from '../../src/config/loader.ts';
import type { TenantConfig } from '../../src/config/loader.ts';
import { CatalogSchema, ToolsSchema } from '../../src/contracts/config.ts';
import type { Tools } from '../../src/contracts/config.ts';
import type { PerformableAction } from '../../src/contracts/agent.ts';
import type { AnyReadTool } from '../../src/plugins/api.ts';
import { Plugins } from '../../src/plugins/plugins.ts';
import { PluginReads } from '../../src/plugins/reads.ts';
import { fakeChatModel } from '../helpers/model.ts';
import type { FakeContent, ModelCall } from '../helpers/model.ts';

/**
 * specs/061-a-stage-is-recorded-only-when-the-chat-shows-it.md § Verification,
 * through the real runner, tools and guardrails. The demo tenant with invented
 * terms, prices and one more step; the requests of V5, V6 and the live log line
 * of V12 are in test/integration.
 */

const FIXTURE = 'test/fixtures/config-steps';
const base = loadTenantConfig(FIXTURE);

const TERMS = {
  foundation: ['from scratch', 'evening classes'],
  advanced: ['master level'],
  'weekend-intensive': ['two full days'],
};
const PROVEN_BY = { nurturing: { terms: TERMS }, offered: { price: true } };

/** The demo tools with a step finished by `nurturing`, its tied flow and its event. */
function toolsWith(provenBy: object | null = PROVEN_BY, silentLink = false): Tools {
  const tools = base.tools!;
  return ToolsSchema.parse({
    ...tools,
    flows: tools.flows.map(flow => {
      if (flow.id === 'student_results') return { ...flow, onStage: 'nurturing' };
      return flow.role === 'payment_link' && silentLink ? { ...flow, silent: true } : flow;
    }),
    fields: tools.fields.map(field =>
      field.funnel ? { ...field, ...(provenBy ? { provenBy } : {}) } : field,
    ),
    events: [
      { id: 'explained', stage: 'nurturing', flowNs: 'content00000000000000_000101' },
      { id: 'priced', stage: 'offered', flowNs: 'content00000000000000_000102' },
    ],
    steps: [
      tools.steps[0],
      { id: 'explain', doneWhen: { stage: 'nurturing' }, description: 'Explain the course.' },
      ...tools.steps.slice(1),
    ],
  });
}

/** The same, with a flow tied to `offered` as well, so dropping that stage asks for a rewrite. */
const withTiedOffer = (): Tools => {
  const tools = toolsWith();
  return {
    ...tools,
    flows: tools.flows.map(flow =>
      flow.id === 'fitting_it_in' ? { ...flow, onStage: 'offered' as const } : flow,
    ),
  };
};

const catalog = CatalogSchema.parse({
  ...base.catalog,
  offerings: base.catalog.offerings.map(offering =>
    offering.id === 'weekend-intensive'
      ? {
          ...offering,
          description: 'Two days. Former students pay $277.',
          price: { amount: 131300, currency: 'USD' },
          paymentMethods: [
            { id: 'card', total: { amount: 131300, currency: 'USD' }, url: offering.url },
            {
              id: 'cash',
              total: { amount: 119900, currency: 'USD' },
              parts: [
                { id: 'deposit', amount: 40000 },
                { id: 'balance', amount: 79900 },
              ],
            },
          ],
        }
      : offering,
  ),
});
const tenantWith = (tools: Tools): TenantConfig => ({ ...base, catalog, tools });

const CHOSEN: ContactActions = {
  sentFlows: new Set(),
  intent: 'prospect',
  offering: 'weekend-intensive',
};
const UNDECIDED: ContactActions = { sentFlows: new Set(), intent: 'prospect' };

const contact = (text: string): HistoryTurn => ({ role: 'user', text });
const agent = (text: string): HistoryTurn => ({ role: 'agent', text });

type Call = [tool: string, input: Record<string, unknown>];
const stageTo = (value: string): Call => ['set_field', { field: 'funnel_stage', value }];
const NURTURING = stageTo('nurturing');
const OFFERED = stageTo('offered');

const say = (text: string, over: object = {}) => ({
  messages: [text],
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: null,
  notes: null,
  ...over,
});
const EXPLAINED = say('It is taught over two full days.');
const SILENT = say('Here is the brochure.');

type Answer = object | string | Error;

interface Turn extends Partial<AgentTurnInput> {
  /** One entry per step of the loop. */
  steps?: Call[][];
  /** The replies written, the rewrite's after the first. */
  replies: Answer[];
  tools?: Tools;
  /** False on a turn whose flows wait for the reply, as a nudge's do. */
  inbound?: boolean;
  refuseFlows?: boolean;
  plugins?: Plugins;
}

async function run({
  steps = [[NURTURING]],
  replies,
  tools = toolsWith(),
  inbound = true,
  refuseFlows = false,
  plugins,
  ...input
}: Turn) {
  const calls: ModelCall[] = [];
  const lines: { fields: object; message: string }[] = [];
  const requests: string[] = [];
  const model = fakeChatModel(call => {
    calls.push(call);
    const step = steps[calls.length - 1];
    const answer = replies[calls.length - 1 - steps.length];
    if (answer instanceof Error) throw answer;
    const content: FakeContent[] = step
      ? step.map(([toolName, args], index) => ({
          type: 'tool-call',
          toolCallId: `call-${calls.length}-${index}`,
          toolName,
          input: args,
        }))
      : [{ type: 'text', text: typeof answer === 'string' ? answer : JSON.stringify(answer) }];
    return {
      content,
      usage: { inputTokens: { total: 100 }, outputTokens: { total: 10 } },
    };
  });
  const stage = new ActionStage();
  const performAction = (_subscriber: string, action: PerformableAction) => {
    requests.push(action.id);
    return refuseFlows ? Promise.reject(new Error('refused')) : Promise.resolve();
  };
  const flows = inbound
    ? new FlowSends({
        performer: { performAction },
        subscriberId: 's1',
        logger: { warn: () => {} },
      })
    : undefined;
  const result = await new LangGraphRunner({
    model,
    modelSpec: 'mock:demo',
    config: () => tenantWith(tools),
    maxOutputTokens: 500,
    temperature: 0,
    plugins,
  }).run({
    text: 'hello',
    history: [],
    contact: CHOSEN,
    stage,
    flows,
    logger: { info: (fields, message) => lines.push({ fields, message }) },
    ...input,
  });
  const answers = calls
    .flatMap(call => call.messages)
    .filter(message => message.type === 'tool')
    .map(message => JSON.parse(String(message.content)) as Record<string, unknown>);
  return {
    result,
    stage,
    calls,
    lines,
    requests,
    answers,
    said: result.reply.messages,
    written: stage.staged.flatMap(action => (action.tool === 'set_field' ? [action.value] : [])),
    rewrites: calls.length - steps.length - 1,
  };
}

const notShown = (value: string) => ({
  fields: { field: 'funnel_stage', stage: value },
  message: 'stage not shown',
});

describe('a stage nothing is listed for is recorded as it was (specs/061 V1)', () => {
  it('writes the stage, sends its flow in the loop and carries its event', async () => {
    const { written, answers, requests, stage, lines, rewrites } = await run({
      tools: toolsWith(null),
      replies: [SILENT],
    });
    expect(written).toEqual(['nurturing']);
    expect(answers[0]).toMatchObject({ staged: true, flowSent: 'student_results' });
    expect(requests).toEqual(['student_results']);
    expect(stage.staged[0]).toMatchObject({ followOn: { id: 'explained' } });
    expect(lines).toEqual([]);
    expect(rewrites).toBe(0);
  });

  it('checks nothing for a stage without an entry beside one that has it', async () => {
    const { written, rewrites } = await run({
      steps: [[stageTo('prepared')]],
      replies: [SILENT],
    });
    expect(written).toEqual(['prepared']);
    expect(rewrites).toBe(0);
  });

  it('checks nothing for the stage the contact is already at', async () => {
    const { written, lines } = await run({
      contact: { ...CHOSEN, funnelStage: 'nurturing' },
      replies: [SILENT],
    });
    expect(written).toEqual(['nurturing']);
    expect(lines).toEqual([]);
  });
});

describe('a term of the offering proves the stage (specs/061 V2)', () => {
  it.each([
    ['its own term', CHOSEN, 'Over TWO  full days.', true],
    ["another offering's term", CHOSEN, 'It is master level.', false],
    ['one term with no offering', UNDECIDED, 'One is two full days.', false],
    [
      'a term of each with no offering',
      UNDECIDED,
      'One starts from scratch, one is master level and one is two full days.',
      true,
    ],
  ])('%s', async (_name, who, text, proven) => {
    const { written } = await run({ contact: who, replies: [say(text), say('Noted.')] });
    expect(written).toEqual(proven ? ['nurturing'] : []);
  });

  it('reads the offering recorded on the same turn', async () => {
    const { written } = await run({
      contact: UNDECIDED,
      steps: [[['set_field', { field: 'course', value: 'advanced' }], NURTURING]],
      replies: [say('It is master level.')],
    });
    expect(written).toEqual(['advanced', 'nurturing']);
  });
});

describe('a price of the offering proves `offered` (specs/061 V3)', () => {
  it.each([
    ['the price', CHOSEN, 'It costs $1,313.', true],
    ['the price with cents', CHOSEN, 'It costs $ 1313.00', true],
    ["a method's total", CHOSEN, 'In cash it is 1,199 USD.', true],
    ['an amount in the description', CHOSEN, 'For you, $277.', true],
    ['a part', CHOSEN, 'A $400 deposit holds it.', false],
    ["another offering's price", CHOSEN, 'That one costs $680.', false],
    ['a price with no offering recorded', UNDECIDED, 'It costs $1,313.', false],
  ])('%s', async (_name, who, text, proven) => {
    const { written } = await run({
      contact: who,
      steps: [[OFFERED]],
      replies: [say(text), say('Noted.')],
    });
    expect(written).toEqual(proven ? ['offered'] : []);
  });
});

describe("only the agent's own messages prove a stage (specs/061 V4)", () => {
  const plain = say('Noted.');

  it('reads the closing question, which is delivered with the reply', async () => {
    const reply = say('Noted.', { closing_question: 'Would two full days suit you?' });
    expect((await run({ replies: [reply] })).written).toEqual(['nurturing']);
  });

  it('reads an earlier agent message', async () => {
    const history = [agent('It is two full days.'), contact('ok')];
    expect((await run({ history, replies: [plain] })).written).toEqual(['nurturing']);
  });

  it('puts together what several messages say', async () => {
    const history = [
      agent('One starts from scratch.'),
      contact('and?'),
      agent('Another is master level.'),
      contact('and?'),
    ];
    const { written } = await run({ contact: UNDECIDED, history, replies: [EXPLAINED] });
    expect(written).toEqual(['nurturing']);
  });

  it("does not read the contact's messages, `notes` or a flow", async () => {
    const { written } = await run({
      text: 'is it two full days?',
      history: [contact('two full days?')],
      steps: [[['send_flow', { flow: 'intensive_brochure' }], NURTURING]],
      replies: [say('Noted.', { notes: 'two full days' }), plain],
    });
    expect(written).toEqual([]);
  });

  it('does not read a page a plugin read', async () => {
    const tool: AnyReadTool = {
      name: 'page_lookup',
      description: 'Reads the course page.',
      parameters: {},
      result: { title: { type: 'text', maxLength: 80 } },
      read: () => ({ title: 'It is two full days.' }),
    };
    const { written, answers } = await run({
      plugins: new Plugins([{ plugin: 'example-pages', tool }], ['example-pages']),
      pluginReads: new PluginReads({
        subscriberId: '5550000000061',
        logger: { info: () => {}, warn: () => {}, error: () => {} },
      }),
      steps: [[['page_lookup', {}]], [NURTURING]],
      replies: [plain, plain],
    });
    expect(JSON.stringify(answers)).toContain('two full days');
    expect(written).toEqual([]);
  });
});

describe('a proven stage sends its flow before the reply (specs/061 V5)', () => {
  it('holds the flow while the model writes, then sends it', async () => {
    const { answers, requests, stage, rewrites, result } = await run({ replies: [EXPLAINED] });
    expect(answers[0]).toMatchObject({
      staged: true,
      flowHeld: 'student_results',
      nextStep: { id: 'price' },
    });
    expect(requests).toEqual(['student_results']);
    expect(stage.staged).toEqual([
      expect.objectContaining({
        value: 'nurturing',
        followOn: expect.objectContaining({ id: 'explained' }) as unknown,
      }),
    ]);
    expect(stage.records('staged').map(({ id }) => id)).toEqual([
      'funnel_stage',
      'student_results',
    ]);
    expect(rewrites).toBe(0);
    expect(result.interventions).toEqual([]);
  });

  it.each<[string, Partial<Turn>, string]>([
    ['the reply has to show the stage', {}, 'before your reply, and only if'],
    ['its flows follow the reply', { inbound: false }, 'after your reply, and only if'],
    [
      'an earlier message shows it',
      { history: [agent('It is two full days.')] },
      'before your reply.',
    ],
  ])('says when the held flow goes out, when %s', async (_name, input, expected) => {
    // Three steps, so the last call is the reply step, which reads the notice.
    const more: Call = ['add_tag', { tag: 'interested_foundation' }];
    const { answers, calls } = await run({
      ...input,
      steps: [[NURTURING], [more], [more]],
      replies: [EXPLAINED],
    });
    expect(answers[0]!.note).toContain(expected);
    const notice = JSON.stringify(calls.at(-1)!.messages.at(-1)!.content);
    expect(notice).toContain('HELD for set_field funnel_stage=nurturing');
    expect(notice).toContain(expected);
  });

  it('holds nothing in the notice once the model staged the flow itself', async () => {
    const own: Call = ['send_flow', { flow: 'student_results' }];
    const { calls } = await run({
      inbound: false,
      steps: [[NURTURING], [own], [own]],
      replies: [EXPLAINED],
    });
    expect(JSON.stringify(calls.at(-1)!.messages.at(-1)!.content)).not.toContain('HELD');
  });

  it('stages the flow on a turn whose flows follow the reply', async () => {
    const { stage } = await run({ inbound: false, replies: [EXPLAINED] });
    expect(stage.staged.map(({ id }) => id)).toEqual(['funnel_stage', 'student_results']);
  });

  it('keeps the reply and the stage when ManyChat refuses the flow', async () => {
    const { said, written, stage } = await run({ refuseFlows: true, replies: [EXPLAINED] });
    expect(said).toEqual(EXPLAINED.messages);
    expect(written).toEqual(['nurturing']);
    expect(stage.sent[0]!.records[0]).toMatchObject({ status: 'failed' });
  });

  it('sends it once when the model also calls it', async () => {
    const { requests } = await run({
      steps: [[NURTURING, ['send_flow', { flow: 'student_results' }]]],
      replies: [EXPLAINED],
    });
    expect(requests).toEqual(['student_results']);
  });

  it.each([
    ['after the stage', [NURTURING, ['send_flow', { flow: 'student_results' }]]],
    ['before the stage', [['send_flow', { flow: 'student_results' }], NURTURING]],
  ] as [string, Call[]][])(
    'stages it once when the model also calls it %s',
    async (_name, step) => {
      const { stage } = await run({ inbound: false, steps: [step], replies: [EXPLAINED] });
      const flows = stage.staged.filter(({ tool }) => tool === 'send_flow');
      expect(flows.map(({ id }) => id)).toEqual(['student_results']);
    },
  );

  it('keeps the place of the stage and its flow under the cap', async () => {
    const others: Call[] = [
      ['add_tag', { tag: 'interested_foundation' }],
      ['remove_tag', { tag: 'interested_foundation' }],
      ['set_field', { field: 'prior_experience', value: 'none' }],
      ['set_field', { field: 'prior_experience', value: 'some' }],
      ['set_field', { field: 'preferred_schedule', value: 'weekends' }],
      ['set_field', { field: 'preferred_schedule', value: 'weekday_evenings' }],
      ['schedule_nudge', { delay: 'tomorrow' }],
    ];
    const { stage, requests } = await run({
      steps: [[NURTURING, ...others]],
      replies: [EXPLAINED],
    });
    expect(requests).toEqual(['student_results']);
    expect(stage.staged.length + stage.sent.length).toBe(MAX_ACTIONS_PER_TURN);
    expect(stage.dropped.map(({ tool }) => tool)).toEqual(['schedule_nudge']);
  });
});

describe('a dropped claim leaves nothing behind (specs/061 V6)', () => {
  it('writes no stage, sends no flow and leaves the step open', async () => {
    const { stage, requests, result, lines } = await run({ replies: [SILENT, SILENT] });
    expect(stage.staged).toEqual([]);
    expect(stage.records('staged')).toEqual([]);
    expect(requests).toEqual([]);
    expect(result.step).toBe('explain');
    expect(lines).toEqual([notShown('nurturing')]);
  });

  it('gives its places under the cap back', async () => {
    const { stage } = await run({ replies: [SILENT, SILENT] });
    const free = Array.from({ length: MAX_ACTIONS_PER_TURN }, (_empty, index) =>
      stage.stage({ tool: 'add_tag', id: `tag_${index}`, tag: `tag-${index}` }),
    );
    expect(free.every(Boolean)).toBe(true);
  });

  it('is never written ahead of a payment link, whose reply is not written yet', async () => {
    const steps: Call[][] = [
      [OFFERED, ['send_flow', { flow: 'enrolment_link', contactAsked: true }]],
    ];
    const { requests, written, stage } = await run({ steps, replies: [SILENT] });
    expect(requests).toEqual(['enrolment_link', 'funnel_stage']);
    expect(written).toEqual([]);
    expect(stage.records('staged').some(({ value }) => value === 'offered')).toBe(false);
  });

  it('goes ahead of the link when an earlier message shows it', async () => {
    const steps: Call[][] = [
      [OFFERED, ['send_flow', { flow: 'enrolment_link', contactAsked: true }]],
    ];
    const { stage, lines } = await run({
      steps,
      history: [agent('It costs $1,313.')],
      replies: [SILENT],
    });
    expect(stage.sent.map(({ action }) => action.id)).toEqual(['funnel_stage', 'enrolment_link']);
    expect(lines).toEqual([]);
  });

  it('is not written behind a link already out, though the reply shows it', async () => {
    const steps: Call[][] = [
      [OFFERED, ['send_flow', { flow: 'enrolment_link', contactAsked: true }]],
    ];
    const { written, lines, rewrites } = await run({ steps, replies: [say('It costs $1,313.')] });
    expect(written).toEqual([]);
    expect(lines).toEqual([]);
    expect(rewrites).toBe(0);
  });

  it.each([
    ['is not sent when only the reply shows it', [], ['enrolment_link', 'funnel_stage']],
    [
      'is sent when an earlier message let the stage go ahead',
      [agent('It is two full days.')],
      ['funnel_stage', 'explained', 'enrolment_link', 'funnel_stage', 'student_results'],
    ],
  ])('a flow held behind a sent link %s', async (_name, history, expected) => {
    const link: Call = ['send_flow', { flow: 'enrolment_link', contactAsked: true }];
    const { requests } = await run({ history, steps: [[NURTURING, link]], replies: [EXPLAINED] });
    expect(requests).toEqual(expected);
  });
});

describe('a reply built on a dropped claim is written again, once (specs/061 V7)', () => {
  it('asks with no tools, and says what the turn really did', async () => {
    const { calls, rewrites, result } = await run({ replies: [SILENT, SILENT] });
    expect(rewrites).toBe(1);
    const last = calls.at(-1)!;
    expect(last.tools ?? []).toEqual([]);
    const [notice, note] = last.messages.slice(-2).map(message => JSON.stringify(message.content));
    expect(notice).toContain('NEXT STEP: explain.');
    expect(notice).not.toContain('student_results');
    expect(notice).not.toContain('nurturing');
    expect(note).toContain('funnel_stage=nurturing');
    expect(JSON.stringify(last.messages)).not.toContain(SILENT.messages[0]);
    expect(result.usage).toMatchObject({ inputTokens: 300, outputTokens: 30 });
  });

  it('writes again for a held flow alone', async () => {
    const contactBefore = { ...CHOSEN, funnelStage: 'qualifying' };
    const { rewrites } = await run({
      contact: contactBefore,
      steps: [[NURTURING, stageTo('prepared')]],
      replies: [SILENT, SILENT],
    });
    expect(rewrites).toBe(1);
  });

  it('writes nothing again when neither the step nor a flow depended on it', async () => {
    const { rewrites, written, result } = await run({
      steps: [[OFFERED, stageTo('prepared')]],
      replies: [SILENT],
    });
    expect(rewrites).toBe(0);
    expect(written).toEqual(['prepared']);
    expect(result.interventions).toEqual(['stage_not_shown']);
  });
});

describe('the claim is settled on the reply written again (specs/061 V8)', () => {
  it('records the stage and sends its flow when that reply shows it', async () => {
    const { written, requests, said, result } = await run({ replies: [SILENT, EXPLAINED] });
    expect(said).toEqual(EXPLAINED.messages);
    expect(written).toEqual(['nurturing']);
    expect(requests).toEqual(['student_results']);
    expect(result.interventions).toEqual(['stage_not_shown', 'stage_reply_rewritten']);
    expect(result.step).toBe('price');
  });

  it('puts a stage back in its own place, never after a later one', async () => {
    const { written } = await run({
      steps: [[NURTURING, stageTo('prepared')]],
      replies: [SILENT, EXPLAINED],
    });
    expect(written).toEqual(['nurturing', 'prepared']);
  });

  it('settles every claim again, since only this reply is delivered', async () => {
    const priced = say('It costs $1,313.');
    const { written, requests, lines, result } = await run({
      steps: [[NURTURING, OFFERED]],
      replies: [priced, EXPLAINED],
    });
    expect(written).toEqual(['nurturing']);
    expect(requests).toEqual(['student_results']);
    expect(lines).toEqual([notShown('nurturing'), notShown('offered')]);
    expect(result.step).toBe('price');
  });

  it('sends no flow for a stage only the discarded reply showed', async () => {
    const { written, requests } = await run({
      steps: [[NURTURING, OFFERED]],
      tools: withTiedOffer(),
      replies: [EXPLAINED, say('It costs $1,313.')],
    });
    expect(written).toEqual(['offered']);
    expect(requests).toEqual(['fitting_it_in']);
  });

  it('keeps what the first reply showed when the rewrite fails', async () => {
    const { written, said } = await run({
      steps: [[NURTURING, OFFERED]],
      tools: withTiedOffer(),
      replies: [EXPLAINED, new Error('provider down')],
    });
    expect(said).toEqual(EXPLAINED.messages);
    expect(written).toEqual(['nurturing']);
  });

  it('delivers it with the claim dropped when it does not', async () => {
    const again = say('What do you want to learn?');
    const { written, requests, said, lines } = await run({ replies: [SILENT, again] });
    expect(said).toEqual(again.messages);
    expect(written).toEqual([]);
    expect(requests).toEqual([]);
    expect(lines).toHaveLength(1);
  });
});

describe('a rewrite that fails delivers the first reply (specs/061 V9)', () => {
  it.each<[string, Answer]>([
    ['the call fails', new Error('provider down')],
    ['it does not match the schema', '{"messages": 7}'],
    ['it carries working notes', say('Two full days. [Correction? JSON.')],
    ['it hands off', say('A person will help.', { escalate: true, escalation_reason: 'other' })],
    ['it is not confident', say('Two full days.', { confidence: 0.1 })],
  ])('when %s', async (_name, second) => {
    const { said, written, requests, result } = await run({ replies: [SILENT, second] });
    expect(said).toEqual(SILENT.messages);
    expect(result.reply.escalate).toBe(false);
    expect(result.modelError).toBeUndefined();
    expect(result.interventions).toEqual(['stage_not_shown']);
    expect(written).toEqual([]);
    expect(requests).toEqual([]);
  });

  it('rethrows an abort', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    await expect(run({ replies: [SILENT, abort] })).rejects.toThrow('aborted');
  });
});

describe('some turns are not written again (specs/061 V10)', () => {
  it('not after a rewrite for working notes', async () => {
    const { rewrites, said, result, written } = await run({
      replies: [say('Brochure. [Correction? JSON.'), SILENT],
    });
    expect(rewrites).toBe(1);
    expect(said).toEqual(SILENT.messages);
    expect(written).toEqual([]);
    expect(result.interventions).toEqual([
      'working_notes_detected',
      'working_notes_rewritten',
      'stage_not_shown',
    ]);
  });

  it('not when the payment link was sent, or staged from the reply', async () => {
    const sent = await run({
      steps: [[NURTURING, ['send_flow', { flow: 'enrolment_link', contactAsked: true }]]],
      replies: [SILENT],
    });
    expect(sent.rewrites).toBe(0);
    expect(sent.result.interventions).toEqual(['stage_not_shown']);

    const url = catalog.offerings.find(({ id }) => id === 'weekend-intensive')!.url!;
    const staged = await run({
      tools: toolsWith(PROVEN_BY, true),
      replies: [say(`Enrol here: ${url}`)],
    });
    expect(staged.rewrites).toBe(0);
    expect(staged.stage.staged.map(({ id }) => id)).toEqual(['enrolment_link']);
  });

  it('settles nothing on a reply that escalates', async () => {
    const { rewrites, requests, lines, stage, result } = await run({
      replies: [say('Two full days.', { escalate: true, escalation_reason: 'other' })],
    });
    expect(result.reply.escalate).toBe(true);
    expect(rewrites).toBe(0);
    expect(requests).toEqual([]);
    expect(lines).toEqual([]);
    expect(stage.records('discarded')).toEqual([
      expect.objectContaining({ value: 'nurturing', status: 'discarded' }),
    ]);
  });
});

describe('a provenBy that could not work is refused at load (specs/061 V11)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'proven-by-'));
    cpSync(FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  type Fields = Record<string, unknown>[];
  function write(change: (fields: Fields) => Fields) {
    const path = join(dir, 'tools.json');
    const tools = JSON.parse(readFileSync(path, 'utf8')) as { fields: Fields };
    writeFileSync(path, JSON.stringify({ ...tools, fields: change(tools.fields) }));
  }
  const proven = (provenBy: object, id = 'funnel_stage') =>
    write(fields => fields.map(field => (field.id === id ? { ...field, provenBy } : field)));
  const refusal = () => {
    try {
      loadTenantConfig(dir);
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      return (error as Error).message;
    }
    return 'loaded';
  };

  it('loads one that covers the catalog', () => {
    proven(PROVEN_BY);
    expect(refusal()).toBe('loaded');
  });

  it.each<[string, object, string]>([
    ['a key that is no stage', { sold: { price: true } }, 'not one of its values'],
    ['new', { new: { price: true } }, 'does not record'],
    ['link_sent', { link_sent: { price: true } }, 'does not record'],
    ['neither kind', { offered: {} }, 'either "terms" or "price"'],
    ['both kinds', { offered: { price: true, terms: TERMS } }, 'either "terms" or "price"'],
    ['a price that is false', { offered: { price: false } }, 'not true'],
    ['an offering left out', { nurturing: { terms: { ...TERMS, advanced: [] } } }, "'advanced'"],
    [
      'an unknown offering',
      { nurturing: { terms: { ...TERMS, pottery: ['clay'] } } },
      "'pottery', which is not in the catalog",
    ],
    ['a blank term', { nurturing: { terms: { ...TERMS, advanced: [' '] } } }, 'blank'],
    [
      'one term under two offerings, as it is matched',
      { nurturing: { terms: { ...TERMS, advanced: ['TWO  Full Days'] } } },
      "'advanced' and 'weekend-intensive'",
    ],
  ])('refuses %s', (_name, provenBy, message) => {
    proven(provenBy);
    expect(refusal()).toContain("field 'funnel_stage'");
    expect(refusal()).toContain(message);
  });

  it('refuses it on another field, and with no offering field', () => {
    proven({ none: { price: true } }, 'prior_experience');
    expect(refusal()).toContain('field \'prior_experience\' is not marked "funnel"');
    write(fields =>
      fields.map(({ provenBy: _dropped, offering: _mark, ...field }) =>
        field.id === 'funnel_stage' ? { ...field, provenBy: { offered: { price: true } } } : field,
      ),
    );
    expect(refusal()).toContain(
      'field \'funnel_stage\' has "provenBy", but no field is marked "offering"',
    );
  });

  it('refuses an empty one with no offering field', () => {
    write(fields =>
      fields.map(({ offering: _mark, ...field }) =>
        field.id === 'funnel_stage' ? { ...field, provenBy: {} } : field,
      ),
    );
    expect(refusal()).toContain('no field is marked "offering"');
  });

  it('refuses a price that is not a boolean, and a mistyped key', () => {
    proven({ offered: { price: 'yes' } });
    expect(refusal()).toContain('provenBy.offered.price');
    proven({ offered: { prices: true } });
    expect(refusal()).toContain('provenBy.offered');
  });

  it('keeps the previous config on reload', () => {
    const store = new ConfigStore(dir);
    const before = store.get();
    proven({ offered: {} });
    expect(store.reload().ok).toBe(false);
    expect(store.get()).toBe(before);
  });
});

describe('the words stay on the server (specs/061 V12)', () => {
  it('shows the model no term, before the reply or when asking again', async () => {
    const { calls } = await run({ replies: [SILENT, SILENT] });
    const seen = JSON.stringify(calls.map(({ messages, tools }) => ({ messages, tools })));
    for (const term of Object.values(TERMS).flat()) expect(seen).not.toContain(term);
    expect(seen).not.toContain('provenBy');
  });

  it('logs the field and the stage, and nothing the chat says', async () => {
    const { lines } = await run({ text: 'an invented sentence', replies: [SILENT, SILENT] });
    expect(lines).toEqual([notShown('nurturing')]);
  });
});
