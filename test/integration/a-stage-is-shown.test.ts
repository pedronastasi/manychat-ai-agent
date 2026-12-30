import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import { ManyChatHttpClient } from '../../src/channels/manychat/client.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import { ToolsSchema } from '../../src/contracts/config.ts';
import type { Database } from '../../src/db/client.ts';
import { TurnHandler } from '../../src/turn/handler.ts';
import { createTestDatabase } from '../helpers/db.ts';
import { FakeContactFields, fakeManyChatApi } from '../helpers/manychat.ts';
import { fakeChatModel } from '../helpers/model.ts';
import type { FakeContent } from '../helpers/model.ts';

/**
 * specs/061-a-stage-is-recorded-only-when-the-chat-shows-it.md § Verification
 * items 5, 6 and 12 over the ManyChat HTTP boundary, through the real handler
 * and runner: what ManyChat is asked for and when, the turn's record, and the
 * live log line. The demo tenant with invented terms, flow and event.
 */

const TIED_NS = 'content00000000000000_000205';
const EVENT_NS = 'content00000000000000_000206';
const base = loadTenantConfig('test/fixtures/config');
const tenant = {
  ...base,
  tools: ToolsSchema.parse({
    ...base.tools!,
    flows: [
      ...base.tools!.flows.map(({ onStage: _tied, ...flow }) => flow),
      { id: 'gallery', flowNs: TIED_NS, description: 'Student work.', onStage: 'nurturing' },
    ],
    fields: base.tools!.fields.map(field =>
      field.funnel
        ? {
            ...field,
            provenBy: {
              nurturing: {
                terms: {
                  foundation: ['from scratch'],
                  advanced: ['master level'],
                  'weekend-intensive': ['two full days'],
                },
              },
            },
          }
        : field,
    ),
    events: [{ id: 'explained', stage: 'nurturing', flowNs: EVENT_NS }],
  }),
};
const funnel = tenant.tools.fields.find(field => field.funnel)!;

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

let db: Database;
let close: () => Promise<void>;
let contactFields: FakeContactFields;
let api: ReturnType<typeof fakeManyChatApi>;
beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  contactFields = new FakeContactFields();
  api = fakeManyChatApi();
  vi.clearAllMocks();
});
afterEach(async () => {
  await close();
});

/** What the turn asked ManyChat for about the stage, in order. */
const stageRequests = () =>
  api.calls.flatMap(({ body }) => {
    if (body.flow_ns === TIED_NS) return ['flow'];
    if (body.flow_ns === EVENT_NS) return ['event'];
    return body.field_name === funnel.field ? [`stage=${String(body.field_value)}`] : [];
  });

/** A turn whose model records a prospect of the foundation course at `nurturing`. */
async function turn(text: string, ...replies: string[]) {
  let step = 0;
  const model = fakeChatModel(() => {
    step += 1;
    const content: FakeContent[] =
      step === 1
        ? [
            ['intent', 'prospect'],
            ['course', 'foundation'],
            [funnel.id, 'nurturing'],
          ].map(([field, value], index) => ({
            type: 'tool-call',
            toolCallId: `call-${index}`,
            toolName: 'set_field',
            input: { field, value },
          }))
        : [
            {
              type: 'text',
              text: JSON.stringify({
                messages: [replies[step - 2]],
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
  const out = await new TurnHandler({
    db,
    runner: new LangGraphRunner({
      model,
      modelSpec: 'mock:demo',
      config: () => tenant,
      maxOutputTokens: 500,
      temperature: 0,
    }),
    rules: tenant.rules,
    tools: tenant.tools,
    logger,
    raceDeadlineMs: 5000,
    modelAbortMs: 10_000,
    tokenWriter: contactFields,
    tokensEnforced: true,
    actions: new ManyChatHttpClient({
      apiToken: 'test-token',
      baseUrl: 'https://api.example.com',
      replyField: 'ai_message',
      replyFlowNs: 'reply_flow',
      tokenField: 'ai_token',
      fetchImpl: api.fetch,
    }),
  }).handle({
    tenantId: 'demo',
    subscriberId: 's1',
    text,
    channel: 'whatsapp',
    contactName: null,
    locale: null,
    contactToken: contactFields.tokenOf('s1'),
    receivedAt: new Date(),
  });
  const beforeReply = stageRequests();
  await out.afterResponse?.();
  return { out, beforeReply };
}

describe('a proven stage sends its flow before the reply (specs/061 V5)', () => {
  it('sends the flow first, then the stage and its event after the reply', async () => {
    const { out, beforeReply } = await turn('tell me more', 'You start from scratch.');
    expect(out.reply.messages).toEqual(['You start from scratch.']);
    expect(beforeReply).toEqual(['flow']);
    expect(stageRequests()).toEqual(['flow', 'stage=nurturing', 'event']);
  });
});

describe('a dropped claim spends nothing (specs/061 V6)', () => {
  it('sends the flow and the event with the later claim that is proven', async () => {
    const { out } = await turn('tell me more', 'Here you go.', 'What would you like to learn?');
    expect(out.reply.messages).toEqual(['What would you like to learn?']);
    expect(stageRequests()).toEqual([]);
    const rows = await db.query.turns.findMany();
    const actions = JSON.stringify(rows.map(row => row.actions));
    expect(actions).toContain('foundation');
    expect(actions).not.toContain('nurturing');
    expect(actions).not.toContain('gallery');

    await turn('and then?', 'You start from scratch.');
    expect(stageRequests()).toEqual(['flow', 'stage=nurturing', 'event']);
  });
});

describe('a live turn logs the dropped claim (specs/061 V12)', () => {
  it('names the conversation, the field and the stage, and no text of the chat', async () => {
    const { out } = await turn('an invented sentence', 'An invented reply.', 'Another reply.');
    expect(logger.info).toHaveBeenCalledWith(
      { conversation: out.conversationId, field: funnel.id, stage: 'nurturing' },
      'stage not shown',
    );
    const lines = JSON.stringify([logger.info, logger.warn, logger.error].map(fn => fn.mock.calls));
    for (const text of ['an invented sentence', 'An invented reply.', 'Another reply.']) {
      expect(lines).not.toContain(text);
    }
  });
});
