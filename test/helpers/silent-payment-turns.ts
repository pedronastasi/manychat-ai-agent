import type { BaseMessage } from '@langchain/core/messages';
import { FlowSends } from '../../src/agent/flows.ts';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import type { AgentTurnInput } from '../../src/agent/runner.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import type { TenantConfig } from '../../src/config/loader.ts';
import { FakeActions } from './manychat.ts';
import { fakeChatModel } from './model.ts';
import type { FakeContent } from './model.ts';

/**
 * Everything the model is sent by the demo tenant with its payment-link flow
 * silent: the system prompt, and every message, tool definition and tool
 * result of turns that send the flow, are refused it, or leave it out.
 *
 * `test/fixtures/silent-payment/before-the-reply-is-recorded.json` holds what
 * this returned on the code before specs/056, so it uses nothing that code
 * did not have.
 */

type Call = [tool: string, input: Record<string, unknown>];

/** The demo tenant with its payment-link flow marked silent. */
export function silentTenant(): TenantConfig {
  const tenant = loadTenantConfig('test/fixtures/config');
  const tools = tenant.tools!;
  return {
    ...tenant,
    tools: {
      ...tools,
      flows: tools.flows.map(flow =>
        flow.role === 'payment_link' ? { ...flow, silent: true } : flow,
      ),
    },
  };
}

const REPLY = JSON.stringify({
  messages: ['You can enrol here:\nhttps://example.com/enrol/foundation'],
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: null,
  notes: null,
});

const contact = (funnelStage: string) => ({
  intent: 'prospect' as const,
  offering: 'foundation',
  sentFlows: new Set<string>(),
  funnelStage,
});

const TURNS: Record<string, { calls: Call[]; input: Partial<AgentTurnInput>; staged?: boolean }> = {
  'the link with no flow': {
    calls: [],
    input: { text: 'on the website', contact: contact('offered') },
  },
  'the flow refused before prepared': {
    calls: [['send_flow', { flow: 'enrolment_link' }]],
    input: { text: 'on the website', contact: contact('offered') },
  },
  'the flow sent at prepared': {
    calls: [['send_flow', { flow: 'enrolment_link' }]],
    input: { text: 'yes please', contact: contact('prepared') },
  },
  'a nudge turn': {
    calls: [['send_flow', { flow: 'enrolment_link' }]],
    input: {
      contact: contact('prepared'),
      nudge: { since: new Date('2026-01-15T10:00:00Z') },
    },
    staged: true,
  },
};

const seen = (message: BaseMessage) => ({
  type: message.type,
  content: message.content,
  ...('tool_calls' in message ? { tool_calls: message.tool_calls } : {}),
});

export async function silentPaymentTurns() {
  const config = silentTenant();
  const turns: Record<string, unknown> = {};
  let systemPrompt = '';
  for (const [name, { calls, input, staged }] of Object.entries(TURNS)) {
    const requests: { tools: unknown; messages: unknown[] }[] = [];
    const model = fakeChatModel(call => {
      requests.push({ tools: call.tools, messages: call.messages.slice(1).map(seen) });
      const next = call.tools ? calls[requests.length - 1] : undefined;
      const content: FakeContent[] = next
        ? [
            {
              type: 'tool-call',
              toolCallId: `call-${requests.length}`,
              toolName: next[0],
              input: next[1],
            },
          ]
        : [{ type: 'text', text: REPLY }];
      return { content };
    });
    const runner = new LangGraphRunner({
      model,
      modelSpec: 'mock:demo',
      config: () => config,
      maxOutputTokens: 500,
      temperature: 0,
    });
    systemPrompt = runner.systemPrompt();
    const flows = new FlowSends({
      performer: new FakeActions(),
      subscriberId: 's1',
      logger: { warn: () => {} },
    });
    await runner.run({ text: '', history: [], ...(staged ? {} : { flows }), ...input });
    turns[name] = requests;
  }
  return { systemPrompt, turns };
}
