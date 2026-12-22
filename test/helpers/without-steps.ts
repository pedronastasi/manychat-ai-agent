import type { BaseMessage } from '@langchain/core/messages';
import { FlowSends } from '../../src/agent/flows.ts';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import type { AgentTurnInput } from '../../src/agent/runner.ts';
import { ActionStage } from '../../src/agent/tools.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import { FakeActions } from './manychat.ts';
import { fakeChatModel } from './model.ts';
import type { FakeContent } from './model.ts';

/**
 * Everything the model is sent by tenants that declare no steps: each
 * tenant's system prompt, and every message, tool definition and tool result
 * of a few scripted turns (specs/055 § Without steps, nothing changes).
 *
 * `test/fixtures/steps/without-steps.json` holds what this returned on the
 * code before specs/055, so it uses nothing that code did not have.
 */

type Call = [tool: string, input: Record<string, unknown>];

const REPLY = JSON.stringify({
  messages: ['Of course.'],
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: 'Would that suit you?',
  notes: null,
});

const PROSPECT = {
  intent: 'prospect' as const,
  offering: 'foundation',
  sentFlows: new Set<string>(),
};

const TURNS: Record<string, { calls: Call[]; input: Partial<AgentTurnInput>; staged?: boolean }> = {
  'the payment link, refused before prepared': {
    calls: [
      ['send_flow', { flow: 'enrolment_link' }],
      ['set_field', { field: 'funnel_stage', value: 'offered' }],
      ['send_flow', { flow: 'foundation_brochure' }],
    ],
    input: { text: 'how much is it?', contact: { ...PROSPECT, funnelStage: 'nurturing' } },
  },
  'a new contact who asks to pay': {
    calls: [
      ['set_field', { field: 'intent', value: 'prospect' }],
      ['set_field', { field: 'course', value: 'foundation' }],
      ['send_flow', { flow: 'enrolment_link', contactAsked: true }],
    ],
    input: { text: 'I want to enrol, send me the link' },
  },
  'the payment link at prepared': {
    calls: [['send_flow', { flow: 'enrolment_link' }]],
    input: {
      text: 'yes please',
      contact: { ...PROSPECT, funnelStage: 'prepared' },
      history: [
        { role: 'user', text: 'I have everything' },
        {
          role: 'agent',
          text: 'Shall I send you the ways to pay?',
          actions: [
            { tool: 'set_field', id: 'funnel_stage', value: 'prepared', status: 'performed' },
          ],
        },
      ],
    },
  },
  'a nudge turn': {
    calls: [['send_flow', { flow: 'student_results' }]],
    input: {
      contact: { ...PROSPECT, funnelStage: 'offered' },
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

async function record(dir: string, name: string) {
  const config = loadTenantConfig(dir);
  const { calls, input, staged } = TURNS[name]!;
  const requests: { tools: unknown; messages: unknown[] }[] = [];
  const stage = new ActionStage();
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
  const flows = new FlowSends({
    performer: new FakeActions(),
    subscriberId: 's1',
    logger: { warn: () => {} },
  });
  const result = await runner.run({
    text: '',
    history: [],
    stage,
    ...(staged ? {} : { flows }),
    ...input,
  });
  return { requests, records: stage.records('staged'), result: { ...result, latencyMs: 0 } };
}

export async function withoutSteps() {
  const prompts = Object.fromEntries(
    ['config', 'config-alt', 'config-overrides', 'config-repair'].map(name => {
      const config = loadTenantConfig(`test/fixtures/${name}`);
      const runner = new LangGraphRunner({
        model: fakeChatModel(() => ({ content: [] })),
        modelSpec: 'mock:demo',
        config: () => config,
        maxOutputTokens: 500,
        temperature: 0,
      });
      return [name, runner.systemPrompt()];
    }),
  );
  const turns: Record<string, unknown> = {};
  for (const name of Object.keys(TURNS)) turns[name] = await record('test/fixtures/config', name);
  return { prompts, turns };
}
