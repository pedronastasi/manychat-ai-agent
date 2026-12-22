import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FlowSends } from '../../src/agent/flows.ts';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import { createMockModel } from '../../src/agent/mock-provider.ts';
import { buildSystemPrompt } from '../../src/agent/prompt.ts';
import type { AgentTurnInput } from '../../src/agent/runner.ts';
import {
  ActionStage,
  buildTools,
  contactActionsFrom,
  describeAction,
  MAX_ACTIONS_PER_TURN,
  toolsOn,
  ToolTurn,
} from '../../src/agent/tools.ts';
import type { BuildToolsOptions, ContactActions } from '../../src/agent/tools.ts';
import { nextStep, paymentStepReached } from '../../src/agent/tools/steps.ts';
import type { StepFacts } from '../../src/agent/tools/steps.ts';
import { ConfigStore, loadTenantConfig } from '../../src/config/loader.ts';
import type { Tools } from '../../src/contracts/config.ts';
import type { ActionRecord } from '../../src/contracts/agent.ts';
import { caseContact, checkCase, loadCases } from '../../src/evals/cases.ts';
import { FakeActions } from '../helpers/manychat.ts';
import { fakeChatModel } from '../helpers/model.ts';
import type { FakeContent, ModelCall } from '../helpers/model.ts';
import { execute } from '../helpers/tools.ts';
import { withoutSteps } from '../helpers/without-steps.ts';

/**
 * specs/055-the-server-decides-the-next-step-of-the-sale.md § Verification,
 * all but item 5, which is in test/integration. Runs against the demo tenant
 * with steps declared, in test/fixtures/config-steps.
 */

const FIXTURE = 'test/fixtures/config-steps';
const tenant = loadTenantConfig(FIXTURE);
const tools = tenant.tools!;
const step = (id: string) => tools.steps.find(entry => entry.id === id)!;

/** A foundation contact the sale has begun with. */
const atBrochure: ContactActions = {
  sentFlows: new Set(),
  intent: 'prospect',
  funnelStage: 'nurturing',
  offering: 'foundation',
};

const written = (id: string, value: string): ActionRecord => ({
  tool: 'set_field',
  id,
  value,
  status: 'performed',
});

describe('what `steps` refuses at load (specs/055 V1)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'agent-steps-'));
    cpSync(FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  type Raw = Record<string, unknown> & {
    steps?: Record<string, unknown>[];
    flows: Record<string, unknown>[];
    fields: Record<string, unknown>[];
  };
  const edit = (change: (raw: Raw) => void) => {
    const raw = JSON.parse(readFileSync(join(FIXTURE, 'tools.json'), 'utf8')) as Raw;
    change(raw);
    writeFileSync(join(dir, 'tools.json'), JSON.stringify(raw));
  };
  const withSteps = (...steps: Record<string, unknown>[]) =>
    edit(raw => {
      raw.steps = steps.map((entry, index) => ({
        id: `s${index}`,
        description: 'A step.',
        ...entry,
      }));
    });

  it('loads the fixture, and a file without steps', () => {
    expect(tools.steps.map(entry => entry.id)).toEqual([
      'choose_course',
      'brochure',
      'experience',
      'price',
      'starting_needs',
      'enrol',
    ]);
    edit(raw => {
      delete raw.steps;
    });
    expect(loadTenantConfig(dir).tools!.steps).toEqual([]);
  });

  it('refuses steps with no funnel field', () => {
    edit(raw => {
      raw.steps = [{ id: 'a', doneWhen: { field: 'prior_experience' }, description: 'Ask.' }];
      raw.fields = raw.fields.filter(field => !field.funnel);
    });
    expect(() => loadTenantConfig(dir)).toThrow(/steps need a field marked "funnel"/);
  });

  it.each<[string, Record<string, unknown>[], RegExp]>([
    [
      'a repeated id',
      [
        { id: 'a', doneWhen: { stage: 'offered' } },
        { id: 'a', doneWhen: { stage: 'prepared' } },
      ],
      /step ids must be unique/,
    ],
    ['no key', [{ doneWhen: {} }], /name exactly one of/],
    [
      'two keys',
      [{ doneWhen: { stage: 'offered', field: 'prior_experience' } }],
      /name exactly one of/,
    ],
    ['an unknown key', [{ doneWhen: { tag: 'interested_foundation' } }], /steps\.0\.doneWhen/],
    ['an unknown flow', [{ doneWhen: { flow: 'nowhere' } }], /flow 'nowhere', which is not/],
    ['an unknown field', [{ doneWhen: { field: 'nowhere' } }], /field 'nowhere', which is not/],
    ['an unknown stage', [{ doneWhen: { stage: 'nowhere' } }], /steps\.0\.doneWhen\.stage/],
    ['the payment-link flow', [{ doneWhen: { flow: 'enrolment_link' } }], /"payment_link" flow/],
    [
      "an offering's flow on a step for everyone",
      [{ doneWhen: { flow: 'foundation_brochure' } }],
      /offerings must be exactly that one/,
    ],
    [
      "an offering's flow on a step of two offerings",
      [{ doneWhen: { flow: 'foundation_brochure' }, offerings: ['foundation', 'advanced'] }],
      /offerings must be exactly that one/,
    ],
    ['the funnel field', [{ doneWhen: { field: 'funnel_stage' } }], /not the funnel field/],
    ['the intent field', [{ doneWhen: { field: 'intent' } }], /the intent field/],
    ['the stage new', [{ doneWhen: { stage: 'new' } }], /stage "new"/],
    [
      'stages out of funnel order',
      [{ doneWhen: { stage: 'prepared' } }, { doneWhen: { stage: 'offered' } }],
      /step 's1' has a stage earlier/,
    ],
    [
      'a step after link_sent',
      [{ doneWhen: { stage: 'link_sent' } }, { doneWhen: { field: 'prior_experience' } }],
      /must be the last/,
    ],
    ['an empty offerings', [{ doneWhen: { stage: 'offered' }, offerings: [] }], /offerings/],
    [
      'an offering the catalog lacks',
      [{ doneWhen: { stage: 'offered' }, offerings: ['evening'] }],
      /step 's0' names offering 'evening'/,
    ],
    [
      'offering for offerings',
      [{ doneWhen: { stage: 'offered' }, offering: 'foundation' }],
      /steps\.0/,
    ],
  ])('refuses %s', (_name, steps, message) => {
    withSteps(...steps);
    expect(() => loadTenantConfig(dir)).toThrow(message);
  });

  it('refuses the opening flow', () => {
    edit(raw => {
      raw.flows.push({ id: 'welcome', flowNs: 'w1', description: 'Hello.', role: 'opening' });
      raw.steps = [{ id: 'a', doneWhen: { flow: 'welcome' }, description: 'Greet.' }];
    });
    expect(() => loadTenantConfig(dir)).toThrow(/"opening" flow/);
  });

  it('refuses offerings with no field marked offering', () => {
    edit(raw => {
      raw.fields = raw.fields.filter(field => !field.offering);
      raw.flows = raw.flows.filter(flow => !flow.offering);
      raw.steps = [
        { id: 'a', doneWhen: { stage: 'offered' }, offerings: ['foundation'], description: 'Ask.' },
      ];
    });
    expect(() => loadTenantConfig(dir)).toThrow(/no field is marked "offering"/);
  });

  it('keeps the previous config when a reload is refused', () => {
    const store = new ConfigStore(dir);
    withSteps({ doneWhen: { stage: 'new' } });
    expect(store.reload().ok).toBe(false);
    expect(store.get().tools!.steps).toHaveLength(6);
  });
});

describe('the step the facts pick (specs/055 V2)', () => {
  const whatsapp = toolsOn(tools, 'whatsapp', 'whatsapp');
  const facts = (given: Partial<StepFacts> = {}): StepFacts => ({
    stage: -1,
    offering: 'foundation',
    flows: new Set(),
    fields: new Set(),
    proposed: new Map(),
    ...given,
  });
  const next = (given?: Partial<StepFacts>, config = whatsapp) =>
    nextStep(config, facts(given))?.id;

  it('is the first unfinished one, in the declared order', () => {
    expect(next({ offering: undefined })).toBe('choose_course');
    expect(next()).toBe('brochure');
  });

  it('is finished by a flow, a field or a stage', () => {
    expect(next({ flows: new Set(['foundation_brochure']) })).toBe('price');
    expect(next({ offering: 'advanced' })).toBe('experience');
    expect(next({ offering: 'advanced', fields: new Set(['prior_experience']) })).toBe('price');
    expect(next({ flows: new Set(['foundation_brochure']), stage: 3 })).toBe('starting_needs');
  });

  it('counts the offering as known however it was learnt, and not by the write alone', () => {
    expect(next({ offering: undefined, fields: new Set(['course']) })).toBe('choose_course');
  });

  it('is finished by a later stage than its own', () => {
    expect(next({ flows: new Set(['foundation_brochure']), stage: 4 })).toBe('enrol');
  });

  it("leaves out another offering's step, and one with offerings while none is known", () => {
    expect(next({ offering: 'weekend-intensive' })).toBe('price');
    const [, ...rest] = tools.steps;
    expect(next({ offering: undefined }, { ...whatsapp, steps: rest })).toBe('price');
  });

  it('counts a flow only inside the history window, and a field however old', () => {
    const since = new Date('2026-01-10T00:00:00Z');
    const actions: ActionRecord[] = [
      { tool: 'send_flow', id: 'foundation_brochure', status: 'performed' },
      written('prior_experience', 'none'),
    ];
    const contact = (createdAt: string) =>
      contactActionsFrom([{ createdAt: new Date(createdAt), actions }], tools, since);
    const pick = (createdAt: string) =>
      new ToolTurn(
        tools,
        new ActionStage(),
        { ...contact(createdAt), intent: 'prospect', offering: 'foundation' },
        {},
      ).nextStep()?.id;
    expect(pick('2026-01-11T00:00:00Z')).toBe('price');
    expect(pick('2026-01-09T00:00:00Z')).toBe('brochure');
    expect(contact('2026-01-09T00:00:00Z').writtenFields).toContain('prior_experience');
  });

  it('leaves out a step whose flow has no version for the channel', () => {
    // A string `flowNs` is the default channel's alone (specs/049).
    expect(next({}, toolsOn(tools, 'instagram', 'whatsapp'))).toBe('price');
  });

  it('passes over a step proposed twice', () => {
    expect(next({ proposed: new Map([['brochure', 1]]) })).toBe('brochure');
    expect(next({ proposed: new Map([['brochure', 2]]) })).toBe('price');
  });

  it('is none when every step is finished or passed over', () => {
    const proposed = new Map(tools.steps.map(entry => [entry.id, 2]));
    expect(next({ proposed })).toBeUndefined();
  });

  it('keeps the payment step reached once it has itself been proposed twice', () => {
    const behind = { flows: new Set(['foundation_brochure']), stage: 4 };
    expect(paymentStepReached(whatsapp, facts(behind))).toBe(true);
    expect(
      paymentStepReached(whatsapp, facts({ ...behind, proposed: new Map([['enrol', 2]]) })),
    ).toBe(true);
    expect(paymentStepReached(whatsapp, facts())).toBe(false);
  });
});

describe('a price asked early (specs/055 V3)', () => {
  it('leaves the skipped brochure as the next step', async () => {
    const stage = new ActionStage();
    const built = buildTools(tools, stage, atBrochure)!;
    const result: unknown = await execute(built.set_field, {
      field: 'funnel_stage',
      value: 'offered',
    });
    expect(result).toEqual({ staged: true });
    expect(new ToolTurn(tools, stage, atBrochure, {}).nextStep()?.id).toBe('brochure');
  });
});

/** Flows sent as an inbound turn sends them, by a ManyChat that may refuse. */
function sending(failing = false) {
  const performer = new FakeActions();
  performer.failing = failing;
  return new FlowSends({ performer, subscriberId: 's1', logger: { warn: () => {} } });
}

const REPLY = {
  messages: ['Of course.'],
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: 'Would you like that?',
  notes: null,
};

/** Runs a turn whose model makes `calls`, one a step, and returns what it was sent. */
async function turnOf(
  calls: [string, Record<string, unknown>][],
  input: Partial<AgentTurnInput> = {},
  config = tenant,
) {
  const requests: ModelCall[] = [];
  const model = fakeChatModel(call => {
    requests.push(call);
    const next = call.tools ? calls[requests.length - 1] : undefined;
    const content: FakeContent[] = next
      ? [
          {
            type: 'tool-call',
            toolCallId: `c${requests.length}`,
            toolName: next[0],
            input: next[1],
          },
        ]
      : [{ type: 'text', text: JSON.stringify(REPLY) }];
    return { content };
  });
  const runner = new LangGraphRunner({
    model,
    modelSpec: 'mock:demo',
    config: () => config,
    maxOutputTokens: 500,
    temperature: 0,
  });
  const result = await runner.run({
    text: 'yes please',
    history: [],
    contact: atBrochure,
    ...input,
  });
  const sent = (index: number) => JSON.stringify(requests.at(index)!.messages.slice(1));
  return { result, first: sent(0), last: sent(-1) };
}

const PRICE = { id: 'price', description: step('price').description };
const notice = (id: string) => `NEXT STEP: ${id}. ${step(id).description}`;

describe('a call that changes the next step (specs/055 V4)', () => {
  it('set_field returns the new one', async () => {
    const built = buildTools(tools, new ActionStage(), {
      sentFlows: new Set(),
      intent: 'prospect',
    })!;
    expect(await execute(built.set_field, { field: 'course', value: 'foundation' })).toMatchObject({
      staged: true,
      nextStep: { id: 'brochure', description: step('brochure').description },
    });
    // Another field, which finishes nothing of this course's.
    expect(
      await execute(built.set_field, { field: 'preferred_schedule', value: 'weekends' }),
    ).toEqual({ staged: true });
  });

  it('send_flow returns the new one, sent now or staged', async () => {
    const sent = buildTools(tools, new ActionStage(), atBrochure, undefined, { flows: sending() })!;
    expect(await execute(sent.send_flow, { flow: 'foundation_brochure' })).toEqual({
      sent: true,
      nextStep: PRICE,
    });
    const nudge = buildTools(tools, new ActionStage(), atBrochure, undefined, { nudgeTurn: true })!;
    expect(await execute(nudge.send_flow, { flow: 'foundation_brochure' })).toEqual({
      staged: true,
      nextStep: PRICE,
    });
  });

  it('returns null when none is left', async () => {
    for (const flows of [undefined, sending()]) {
      const built = buildTools(
        tools,
        new ActionStage(),
        { ...atBrochure, funnelStage: 'prepared', sentFlows: new Set(['foundation_brochure']) },
        undefined,
        { flows },
      )!;
      expect(await execute(built.send_flow, { flow: 'enrolment_link' })).toMatchObject({
        nextStep: null,
      });
    }
  });

  it('a refused flow changes nothing', async () => {
    const stage = new ActionStage();
    const built = buildTools(tools, stage, atBrochure, undefined, { flows: sending(true) })!;
    expect(await execute(built.send_flow, { flow: 'foundation_brochure' })).toEqual({
      sent: false,
    });
    expect(new ToolTurn(tools, stage, atBrochure, {}).nextStep()?.id).toBe('brochure');
  });

  it('an action over the cap changes nothing', async () => {
    const stage = new ActionStage();
    for (let index = 0; index < MAX_ACTIONS_PER_TURN; index++) {
      stage.stage({ tool: 'add_tag', id: `t${index}`, tag: `t${index}` });
    }
    const contact: ContactActions = { ...atBrochure, sentFlows: new Set(['foundation_brochure']) };
    const built = buildTools(tools, stage, contact)!;
    expect(await execute(built.set_field, { field: 'funnel_stage', value: 'offered' })).toEqual({
      staged: false,
    });
    expect(new ToolTurn(tools, stage, contact, {}).nextStep()?.id).toBe('price');
  });

  it('starts the turn on the step, and gives the reply step the one after it', async () => {
    // Three calls, so the reply is written from the notice, not the results.
    const { result, first, last } = await turnOf(
      [
        ['send_flow', { flow: 'foundation_brochure' }],
        ['set_field', { field: 'preferred_schedule', value: 'weekends' }],
        ['add_tag', { tag: 'interested_foundation' }],
      ],
      { flows: sending() },
    );
    expect(first).toContain(notice('brochure'));
    expect(first).not.toContain(PRICE.description);
    expect(last).toContain(notice('price'));
    expect(last).not.toContain('tool_calls":[{');
    expect(result.step).toBe('price');
  });

  it('does not repeat the notice when the turn changed nothing', async () => {
    const schedule: [string, Record<string, unknown>] = [
      'set_field',
      { field: 'preferred_schedule', value: 'weekends' },
    ];
    const { last } = await turnOf([schedule, schedule, schedule]);
    expect(last.split('NEXT STEP:')).toHaveLength(2);
  });

  it('says so when every step is behind the contact', async () => {
    const stepsProposed = new Map(tools.steps.map(entry => [entry.id, 2]));
    const { result, first } = await turnOf([], { contact: { ...atBrochure, stepsProposed } });
    expect(first).toContain('NEXT STEP: None is left to propose.');
    expect(result.step).toBeNull();
  });
});

describe('a turn with no next step (specs/055 V6)', () => {
  const opening = {
    id: 'welcome',
    flowNs: 'w1',
    description: 'A welcome that asks about their experience.',
    role: 'opening' as const,
  };
  const withOpening = { ...tenant, tools: { ...tools, flows: [...tools.flows, opening] } };
  const becomesProspect: [string, Record<string, unknown>][] = [
    ['set_field', { field: 'intent', value: 'prospect' }],
  ];

  it.each<[string, Partial<AgentTurnInput>]>([
    ['whose intent is unknown', { contact: { sentFlows: new Set() } }],
    ['who is not a prospect', { contact: { ...atBrochure, intent: 'not_prospect' } }],
    ['at link_sent', { contact: { ...atBrochure, funnelStage: 'link_sent' } }],
    ['on an unbound turn while tokens are enforced', { namesStep: false }],
  ])('is a contact %s', async (_name, input) => {
    const { result, first } = await turnOf([], input);
    expect(first).not.toContain('NEXT STEP');
    expect(result.step).toBeNull();
  });

  it('gets the first step with the result that records prospect', async () => {
    const { result, first, last } = await turnOf(becomesProspect, {
      contact: { sentFlows: new Set() },
    });
    expect(first).not.toContain('NEXT STEP');
    expect(last).toContain(step('choose_course').description);
    expect(result.step).toBe('choose_course');
  });

  it('gets none when that turn queued the opening', async () => {
    const { result, last } = await turnOf(
      becomesProspect,
      { contact: { sentFlows: new Set(), openingDue: true } },
      withOpening,
    );
    expect(last).toContain('openingQueued');
    expect(last).not.toContain('nextStep');
    expect(result.step).toBeNull();
  });
});

describe('the payment link at the payment step (specs/055 V7)', () => {
  const steps = (...ids: string[]): Tools => ({ ...tools, steps: ids.map(step) });
  /** A sale with no place for `prepared`: the brochure or the question, then paying. */
  const short = steps('brochure', 'experience', 'enrol');
  const link = async (
    config: Tools,
    contact: ContactActions,
    options: BuildToolsOptions & { contactAsked?: boolean } = {},
  ) => {
    const { contactAsked, ...rest } = options;
    const stage = new ActionStage();
    const built = buildTools(config, stage, contact, undefined, rest)!;
    const result = (await execute(built.send_flow, {
      flow: 'enrolment_link',
      ...(contactAsked === undefined ? {} : { contactAsked }),
    })) as { staged: boolean; reason?: string };
    return { result, records: stage.records('staged') };
  };
  const brochureSent: ContactActions = {
    ...atBrochure,
    sentFlows: new Set(['foundation_brochure']),
  };

  it('is accepted before prepared, and is no bypass', async () => {
    const { result, records } = await link(short, brochureSent, { contactAsked: true });
    expect(result.staged).toBe(true);
    expect(records).toEqual([{ tool: 'send_flow', id: 'enrolment_link', status: 'staged' }]);
  });

  it('is refused while an earlier step is next and the contact did not ask', async () => {
    expect((await link(short, atBrochure)).result).toEqual({
      staged: false,
      reason: 'not_prepared',
    });
    const asked = await link(short, atBrochure, { contactAsked: true });
    expect(asked.records).toEqual([
      { tool: 'send_flow', id: 'enrolment_link', status: 'staged', contactAsked: true },
    ]);
  });

  it('is accepted at prepared whatever step is next', async () => {
    const { result } = await link(short, { ...atBrochure, funnelStage: 'prepared' });
    expect(result.staged).toBe(true);
  });

  it('is not held back by a step passed over, of another offering, or of another channel', async () => {
    const passed = { ...atBrochure, stepsProposed: new Map([['brochure', 2]]) };
    expect((await link(short, passed)).result.staged).toBe(true);
    const intensive = { ...atBrochure, offering: 'weekend-intensive' };
    expect((await link(short, intensive)).result.staged).toBe(true);
    const onInstagram: Tools = {
      ...short,
      flows: tools.flows.map(flow =>
        flow.role === 'payment_link' ? { ...flow, flowNs: { instagram: 'pay-ig' } } : flow,
      ),
    };
    expect((await link(onInstagram, atBrochure, { channel: 'instagram' })).result.staged).toBe(
      true,
    );
  });

  it('stays open to a contact answering the second proposal of the payment step', async () => {
    const twice = { ...brochureSent, stepsProposed: new Map([['enrol', 2]]) };
    expect((await link(short, twice)).result.staged).toBe(true);
  });
});

describe('a tenant without steps (specs/055 V8)', () => {
  it('sends the model what it sent before the spec, byte for byte', async () => {
    const before: unknown = JSON.parse(
      readFileSync('test/fixtures/steps/without-steps.json', 'utf8'),
    );
    // Through JSON, as the record was written: an undefined key is not one.
    expect(JSON.parse(JSON.stringify(await withoutSteps()))).toEqual(before);
  });

  it('reports no step', async () => {
    const config = { ...tenant, tools: { ...tools, steps: [] } };
    expect((await turnOf([], {}, config)).result).not.toHaveProperty('step');
  });

  it('is the only one whose SALES default carries an order', () => {
    const prompt = (config: Tools, overrides = {}) =>
      buildSystemPrompt(tenant.persona, tenant.catalog, tenant.rules, config, { overrides })
        .staticPrefix;
    const orders = [
      'Before the first content flow',
      'never in a fixed order',
      'The relationship comes before the sale',
      'Once the stage is offered, the closing question',
    ];
    for (const order of orders) {
      expect(prompt({ ...tools, steps: [] })).toContain(order);
      expect(prompt(tools)).not.toContain(order);
    }
    expect(prompt(tools)).toContain('- Never propose a different step.');
    // The rules stay when the tenant writes its own SALES section (specs/044).
    expect(prompt(tools, { sales: 'Sell kindly.' })).toContain('- Never propose a different step.');
    // Per contact, so never in the cached prompt.
    for (const { description } of tools.steps) expect(prompt(tools)).not.toContain(description);
  });
});

describe('the eval cases of a tenant with steps (specs/055 V9)', () => {
  const cases = loadCases('evals/steps');

  it.each(cases.map(testCase => [testCase.id, testCase] as const))(
    '%s ends on the step it names',
    async (_id, testCase) => {
      const stage = new ActionStage();
      const runner = new LangGraphRunner({
        model: createMockModel('demo'),
        modelSpec: 'mock:demo',
        config: () => tenant,
        maxOutputTokens: 500,
        temperature: 0,
      });
      const result = await runner.run({
        text: testCase.text,
        history: testCase.history,
        contact: caseContact(testCase),
        stage,
      });
      expect(testCase.expect.next_step).not.toBeUndefined();
      expect(testCase.review).toBeDefined();
      const failures = checkCase({
        testCase,
        reply: result.reply,
        catalog: tenant.catalog,
        latencyMs: 0,
        latencyBudgetMs: 1,
        actions: stage.staged.map(describeAction),
        step: result.step,
      });
      expect(failures).toEqual([]);
    },
  );

  it('fails on another step, and on a tenant that declares none', () => {
    const testCase = cases.find(entry => entry.expect.next_step === 'price')!;
    const reply = { ...REPLY, messages: ['Would you like that?'] };
    const input = { testCase, reply, catalog: tenant.catalog, latencyMs: 0, latencyBudgetMs: 1 };
    const failures = (given: string | null | undefined) => checkCase({ ...input, step: given });
    expect(failures('price')).not.toContainEqual(expect.stringContaining('next_step'));
    expect(failures('brochure')).toContain('next_step expected price, got brochure');
    expect(failures(null)).toContain('next_step expected price, got none');
    expect(failures(undefined)).toContain('next_step expected, but the tenant declares no steps');
  });
});
