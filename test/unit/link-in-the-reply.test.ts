import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FlowSends } from '../../src/agent/flows.ts';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import type { AgentTurnInput } from '../../src/agent/runner.ts';
import { ActionStage, MAX_ACTIONS_PER_TURN } from '../../src/agent/tools.ts';
import type { ContactActions } from '../../src/agent/tools.ts';
import type { TenantConfig } from '../../src/config/loader.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import type { Tools } from '../../src/contracts/config.ts';
import { FakeActions } from '../helpers/manychat.ts';
import { fakeChatModel } from '../helpers/model.ts';
import type { FakeContent } from '../helpers/model.ts';
import { silentPaymentTurns, silentTenant } from '../helpers/silent-payment-turns.ts';

/**
 * specs/056-a-link-in-the-reply-is-recorded-by-the-server.md § Verification,
 * all but item 5, which is in test/integration. The demo tenant with its
 * payment-link flow silent, and a model that writes the link itself.
 */

const PAYMENT = 'enrolment_link';
const PAYMENT_NS = 'content00000000000000_000004';
const FOUNDATION_URL = 'https://example.com/enrol/foundation';
const ADVANCED_URL = 'https://example.com/enrol/advanced';
const tenant = silentTenant();

const at = (funnelStage: string, extra: Partial<ContactActions> = {}): ContactActions => ({
  sentFlows: new Set(),
  intent: 'prospect',
  offering: 'foundation',
  funnelStage,
  ...extra,
});

const saying = (message: string, extra: object = {}) => ({
  messages: [message],
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: null,
  notes: null,
  ...extra,
});
const WITH_LINK = saying(`You can enrol here:\n${FOUNDATION_URL}`);

type Call = [tool: string, input: Record<string, unknown>];

interface Turn {
  contact: ContactActions;
  reply?: object;
  calls?: Call[];
  config?: TenantConfig;
  input?: Partial<AgentTurnInput>;
  /** ManyChat refuses every flow the turn sends. */
  failing?: boolean;
  /** A nudge turn, whose flows are staged rather than sent. */
  nudge?: boolean;
}

/** Runs one turn: all of `calls` in the model's first step, then `reply`. */
async function turn({ contact, reply = WITH_LINK, calls = [], config = tenant, ...rest }: Turn) {
  let step = 0;
  const model = fakeChatModel(() => {
    step += 1;
    const content: FakeContent[] =
      step === 1 && calls.length > 0
        ? calls.map(([toolName, input], index) => ({
            type: 'tool-call',
            toolCallId: `call-${index}`,
            toolName,
            input,
          }))
        : [{ type: 'text', text: JSON.stringify(reply) }];
    return { content };
  });
  const runner = new LangGraphRunner({
    model,
    modelSpec: 'mock:demo',
    config: () => config,
    maxOutputTokens: 500,
    temperature: 0,
  });
  const performer = new FakeActions();
  performer.failing = rest.failing ?? false;
  const stage = new ActionStage();
  const result = await runner.run({
    text: 'on the website',
    history: [],
    stage,
    contact,
    ...(rest.nudge
      ? { nudge: { since: new Date('2026-01-15T10:00:00Z') } }
      : {
          flows: new FlowSends({ performer, subscriberId: 's1', logger: { warn: () => {} } }),
        }),
    ...rest.input,
  });
  return {
    result,
    stage,
    recorded: stage.staged.filter(
      action => action.tool === 'send_flow' && action.origin === 'reply',
    ),
  };
}

const RECORDED = {
  tool: 'send_flow',
  id: PAYMENT,
  flowNs: PAYMENT_NS,
  followOn: { tool: 'set_field', id: 'funnel_stage', field: 'funnel_stage', value: 'link_sent' },
  origin: 'reply',
};

const withTools = (change: (tools: Tools) => Tools): TenantConfig => ({
  ...tenant,
  tools: change(tenant.tools!),
});
const editPayment = (edit: Partial<Tools['flows'][number]>) =>
  withTools(tools => ({
    ...tools,
    flows: tools.flows.map(flow => (flow.id === PAYMENT ? { ...flow, ...edit } : flow)),
  }));

describe('a link in the reply is recorded (specs/056 V1)', () => {
  it.each(['new', 'offered', 'prepared'])('stages the flow for a contact at %s', async stage => {
    const { stage: staged, recorded } = await turn({ contact: at(stage) });
    expect(recorded).toEqual([RECORDED]);
    expect(staged.records('staged')).toEqual([
      { tool: 'send_flow', id: PAYMENT, status: 'staged', origin: 'reply' },
    ]);
  });

  it('stages it when the model’s own call was refused in the same turn', async () => {
    const { recorded, stage } = await turn({
      contact: at('offered'),
      calls: [['send_flow', { flow: PAYMENT }]],
    });
    expect(stage.sent).toEqual([]);
    expect(recorded).toEqual([RECORDED]);
  });

  it('stages it last, with the event of `link_sent`, on a prospect recorded this turn', async () => {
    const event = { id: 'checkout', stage: 'link_sent' as const, flowNs: 'checkout_ns' };
    const { stage } = await turn({
      contact: { sentFlows: new Set() },
      config: withTools(tools => ({ ...tools, events: [event] })),
      calls: [
        ['set_field', { field: 'intent', value: 'prospect' }],
        ['set_field', { field: 'funnel_stage', value: 'offered' }],
      ],
    });
    expect(stage.staged.map(action => action.id)).toEqual(['intent', 'funnel_stage', PAYMENT]);
    expect(stage.staged.at(-1)).toEqual({
      ...RECORDED,
      followOn: {
        ...RECORDED.followOn,
        followOn: { tool: 'send_event', id: 'checkout', flowNs: 'checkout_ns' },
      },
    });
  });

  it('counts the link with its percent-encoding undone', async () => {
    const config = {
      ...tenant,
      catalog: {
        ...tenant.catalog,
        offerings: tenant.catalog.offerings.map(offering =>
          offering.id === 'foundation'
            ? { ...offering, url: 'https://example.com/enrol/course-%E2%9C%93/' }
            : offering,
        ),
      },
    };
    const reply = saying('Enrol here: https://example.com/enrol/course-✓');
    expect((await turn({ contact: at('offered'), config, reply })).recorded).toHaveLength(1);
  });

  it('follows the same rule on a nudge turn', async () => {
    expect((await turn({ contact: at('offered'), nudge: true })).recorded).toEqual([RECORDED]);
  });

  it('leaves no next step on a tenant with steps, since the sale has reached the link', async () => {
    const steps = loadTenantConfig('test/fixtures/config-steps').tools!.steps;
    const config = withTools(tools => ({ ...tools, steps }));
    const without = await turn({ contact: at('offered'), config, reply: saying('Of course.') });
    expect(without.result.step).not.toBeNull();
    expect((await turn({ contact: at('offered'), config })).result.step).toBeNull();
  });
});

describe('what is not recorded from the reply (specs/056 V2)', () => {
  const cases: Record<string, Turn> = {
    'the reply carries no link': { contact: at('offered'), reply: saying('Pay by transfer.') },
    'a longer URL starts with the link': {
      contact: at('offered'),
      reply: saying(`${FOUNDATION_URL}-plus or ${FOUNDATION_URL}/extra`),
    },
    'the reply escalates with the link': {
      contact: at('offered'),
      reply: saying(`Pay at ${FOUNDATION_URL}`, {
        escalate: true,
        escalation_reason: 'explicit_request',
      }),
    },
    'the reply escalates without the link': {
      contact: at('offered'),
      reply: saying('A person will help.', {
        escalate: true,
        escalation_reason: 'explicit_request',
      }),
    },
    'low confidence replaces the reply that had the link': {
      contact: at('offered'),
      reply: saying(`Pay at ${FOUNDATION_URL}`, { confidence: 0 }),
    },
    'the model sent the flow': {
      contact: at('prepared'),
      calls: [['send_flow', { flow: PAYMENT }]],
    },
    'the model staged the flow on a nudge turn': {
      contact: at('prepared'),
      calls: [['send_flow', { flow: PAYMENT }]],
      nudge: true,
    },
    'the model’s send failed': {
      contact: at('prepared'),
      calls: [['send_flow', { flow: PAYMENT }]],
      failing: true,
    },
    // The demo tenant's payment flow is `repeatable`: held to the same rule.
    'the flow was performed for the contact before': {
      contact: at('offered', { sentFlows: new Set([PAYMENT]) }),
    },
    'the stage is link_sent': { contact: at('link_sent') },
    'the contact is not a prospect': { contact: at('new', { intent: 'not_prospect' }) },
    'the contact’s intent is unknown': { contact: at('new', { intent: undefined }) },
    'the channel has no flow': { contact: at('offered'), input: { channel: 'instagram' } },
  };

  it.each(Object.entries(cases))('nothing when %s', async (_name, given) => {
    expect((await turn(given)).recorded).toEqual([]);
  });

  it('delivers the model’s own handoff with the link it wrote', async () => {
    const { result } = await turn(cases['the reply escalates with the link']!);
    expect(result.reply.escalate).toBe(true);
    expect(result.reply.messages.join('\n')).toContain(FOUNDATION_URL);
  });

  it('records the flow of the turn’s own channel', async () => {
    const { recorded } = await turn({
      contact: at('offered'),
      config: editPayment({ flowNs: { instagram: 'pay_ig' } }),
      input: { channel: 'instagram' },
    });
    expect(recorded).toEqual([{ ...RECORDED, flowNs: 'pay_ig' }]);
  });
});

describe('a link to another offering (specs/056 V3)', () => {
  it('is recorded, and the offering field is not written', async () => {
    const { recorded, stage } = await turn({
      contact: at('offered', { offering: 'foundation' }),
      reply: saying(`The advanced one is here: ${ADVANCED_URL}`),
    });
    expect(recorded).toEqual([RECORDED]);
    expect(stage.staged).toHaveLength(1);
  });
});

describe('a turn at the per-turn cap (specs/056 V4)', () => {
  it('still records the link', async () => {
    const { recorded, stage } = await turn({
      contact: at('offered'),
      calls: Array.from({ length: MAX_ACTIONS_PER_TURN + 1 }, (_item, index): Call => [
        'write_note',
        { note: 'goal', text: `Reason ${'x'.repeat(index + 1)}` },
      ]),
    });
    expect(stage.dropped).toHaveLength(1);
    expect(stage.staged).toHaveLength(MAX_ACTIONS_PER_TURN + 1);
    expect(recorded).toEqual([RECORDED]);
    expect(stage.staged.at(-1)).toEqual(RECORDED);
  });
});

describe('a tenant without a silent payment flow (specs/056 V6)', () => {
  it('stages nothing when the flow delivers the link itself', async () => {
    const { stage } = await turn({
      contact: at('offered'),
      config: editPayment({ silent: undefined }),
    });
    expect(stage.staged).toEqual([]);
  });

  it('stages nothing when it has no payment-link flow', async () => {
    const config = withTools(tools => ({
      ...tools,
      flows: tools.flows.filter(flow => flow.id !== PAYMENT),
    }));
    expect((await turn({ contact: at('offered'), config })).stage.staged).toEqual([]);
  });

  it('sends the model of a silent one what it sent before the spec', async () => {
    const before: unknown = JSON.parse(
      readFileSync('test/fixtures/silent-payment/before-the-reply-is-recorded.json', 'utf8'),
    );
    expect(JSON.parse(JSON.stringify(await silentPaymentTurns()))).toEqual(before);
  });
});

describe('the eval runner (specs/056 V7)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'agent-reply-link-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /**
   * The real `eval` entry point on a tenant whose schedule text holds the
   * link, which the mock model repeats when asked the price.
   */
  const evaluate = (actions: string[]) => {
    const config = join(dir, 'config');
    cpSync('test/fixtures/config', config, { recursive: true });
    const edit = <T>(file: string, change: (raw: T) => void) => {
      const raw = JSON.parse(readFileSync(join(config, file), 'utf8')) as T;
      change(raw);
      writeFileSync(join(config, file), JSON.stringify(raw));
    };
    edit<{ flows: { id: string; silent?: boolean }[] }>('tools.json', raw => {
      raw.flows.find(flow => flow.id === PAYMENT)!.silent = true;
    });
    edit<{ offerings: { schedule: string }[] }>('catalog.json', raw => {
      raw.offerings[0]!.schedule = `Tuesdays, enrol at ${FOUNDATION_URL}`;
    });
    const suite = join(dir, 'suite');
    mkdirSync(suite);
    const testCase = {
      id: 'price-with-link',
      text: 'how much is it?',
      contact: { intent: 'prospect', funnel_stage: 'offered', offering: 'foundation' },
      expect: { escalate: false, actions },
    };
    writeFileSync(join(suite, 'cases.jsonl'), `${JSON.stringify(testCase)}\n`);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      AGENT_MODEL: 'mock:demo',
      PUBLIC_BASE_URL: 'https://ci.example.com',
      MANYCHAT_SHARED_SECRET: 'ci-secret-ci-secret-ci-secret-xx',
      DATABASE_URL: 'pglite',
      CONFIG_DIR: config,
      EVAL_DIR: suite,
    };
    delete env.EVAL_JUDGE_MODEL;
    const run = spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'evals/run.ts'],
      { env, encoding: 'utf8', timeout: 60_000 },
    );
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  };

  it('prints the action as the server’s, and `expect.actions` sees it', () => {
    const { status, output } = evaluate([`send_flow ${PAYMENT}`]);
    expect(output).toContain(`actions: send_flow ${PAYMENT} (server: reply)`);
    expect(status).toBe(0);
  }, 70_000);

  it('fails a case that expects no action', () => {
    const { status, output } = evaluate([]);
    expect(output).toContain(`got send_flow ${PAYMENT}`);
    expect(status).toBe(1);
  }, 70_000);
});
