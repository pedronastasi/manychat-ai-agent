import type { BaseMessage } from '@langchain/core/messages';
import { FlowSends } from '../../src/agent/flows.ts';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import type { AgentTurnInput } from '../../src/agent/runner.ts';
import { ActionStage } from '../../src/agent/tools.ts';
import type { ContactActions } from '../../src/agent/tools.ts';
import type { TenantConfig } from '../../src/config/loader.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import type { Tools } from '../../src/contracts/config.ts';
import { FakeActions } from './manychat.ts';
import { fakeChatModel } from './model.ts';
import type { FakeContent } from './model.ts';

/** Scripted turns of the demo tenant whose payment message the server builds (specs/057). */

export const PAYMENT_FIXTURE = 'test/fixtures/config-payment';
export const paymentTenant = loadTenantConfig(PAYMENT_FIXTURE);

export const PAYMENT = 'enrolment_link';
export const CHOOSES_STORE: Call = [
  'set_field',
  { field: 'payment_method', value: 'online_store' },
];
export const CHOOSES_TRANSFER: Call = [
  'set_field',
  { field: 'payment_method', value: 'bank_transfer' },
];
export const SENDS_LINK: Call = ['send_flow', { flow: PAYMENT }];
export const ASKED: Call = ['send_flow', { flow: PAYMENT, contactAsked: true }];

export type Call = [tool: string, input: Record<string, unknown>];

export const at = (funnelStage: string, extra: Partial<ContactActions> = {}): ContactActions => ({
  sentFlows: new Set(),
  intent: 'prospect',
  offering: 'foundation',
  funnelStage,
  ...extra,
});

export const saying = (messages: string[], extra: object = {}) => ({
  messages,
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: null,
  notes: null,
  ...extra,
});

export const withTools = (
  change: (tools: Tools) => Tools,
  config: TenantConfig = paymentTenant,
): TenantConfig => ({ ...config, tools: change(config.tools!) });

export interface Scripted {
  contact: ContactActions;
  /** One entry per model step, each a list of calls made together. */
  steps?: Call[][];
  reply?: object;
  config?: TenantConfig;
  input?: Partial<AgentTurnInput>;
  /** ManyChat refuses every flow the turn sends. */
  failing?: boolean;
  nudge?: boolean;
}

const textOf = (message: BaseMessage) =>
  typeof message.content === 'string'
    ? message.content
    : message.content.map(block => (block.type === 'text' ? String(block.text) : '')).join('\n');

/** Runs one turn, and keeps what the model was told in it. */
export async function paymentTurn({
  contact,
  steps = [],
  reply = saying(['Of course!']),
  config = paymentTenant,
  input,
  failing = false,
  nudge = false,
}: Scripted) {
  const results: Record<string, unknown>[] = [];
  const notices: string[] = [];
  let step = 0;
  const model = fakeChatModel(call => {
    const last = call.messages.at(-1)!;
    if (step > 0 && !call.tools) notices.push(textOf(last));
    results.length = 0;
    for (const message of call.messages) {
      if (message.type === 'tool') {
        try {
          results.push(JSON.parse(textOf(message)) as Record<string, unknown>);
        } catch {
          results.push({ error: textOf(message) });
        }
      }
    }
    if (results.length > 0) told.push(...results.slice(told.length));
    const calls = steps[step];
    step += 1;
    const content: FakeContent[] =
      calls && call.tools
        ? calls.map(([toolName, toolInput], index) => ({
            type: 'tool-call',
            toolCallId: `call-${step}-${index}`,
            toolName,
            input: toolInput,
          }))
        : [{ type: 'text', text: JSON.stringify(reply) }];
    return { content };
  });
  /** Every tool result, in the order of the calls. */
  const told: Record<string, unknown>[] = [];
  const warnings: { fields: object; message: string }[] = [];
  const performer = new FakeActions();
  performer.failing = failing;
  const stage = new ActionStage();
  const result = await new LangGraphRunner({
    model,
    modelSpec: 'mock:demo',
    config: () => config,
    maxOutputTokens: 500,
    temperature: 0,
  }).run({
    text: 'the online store, please',
    history: [],
    stage,
    contact,
    logger: { info: () => {}, warn: (fields, message) => warnings.push({ fields, message }) },
    ...(nudge
      ? { nudge: { since: new Date('2026-01-15T10:00:00Z') } }
      : { flows: new FlowSends({ performer, subscriberId: 's1', logger: { warn: () => {} } }) }),
    ...input,
  });
  return {
    result,
    stage,
    told,
    /** What the reply step reads in place of the tool results, when the loop reached it. */
    notice: notices.at(-1),
    warnings,
    chosen: stage.staged.filter(
      action => action.tool === 'send_flow' && action.origin === 'choice',
    ),
    recorded: stage.staged.filter(
      action => action.tool === 'send_flow' && action.origin === 'reply',
    ),
  };
}
