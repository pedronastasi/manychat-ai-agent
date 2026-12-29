import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import { ManyChatHttpClient } from '../../src/channels/manychat/client.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import { ToolsSchema } from '../../src/contracts/config.ts';
import type { InboundMessage } from '../../src/contracts/agent.ts';
import type { Database } from '../../src/db/client.ts';
import { TurnHandler } from '../../src/turn/handler.ts';
import { createTestDatabase } from '../helpers/db.ts';
import { FakeContactFields, fakeManyChatApi } from '../helpers/manychat.ts';
import { fakeChatModel } from '../helpers/model.ts';
import type { FakeContent } from '../helpers/model.ts';

/**
 * specs/060-a-choice-is-recorded-only-when-the-chat-shows-it.md § Verification
 * items 2, 4 and 9 over the ManyChat HTTP boundary, through the real handler
 * and runner: the history the database kept, the event, and the log line. The
 * demo tenant with invented terms and an invented event.
 */

const PICKED_NS = 'content00000000000000_000104';
const base = loadTenantConfig('test/fixtures/config');
const tenant = {
  ...base,
  tools: ToolsSchema.parse({
    ...base.tools!,
    fields: base.tools!.fields.map(field =>
      field.offering
        ? {
            ...field,
            namedBy: {
              foundation: ['foundation'],
              advanced: ['advanced'],
              'weekend-intensive': ['intensive'],
            },
          }
        : field,
    ),
    events: [{ id: 'offering_picked', onOffering: true, flowNs: PICKED_NS }],
  }),
};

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

const inbound = (text: string): InboundMessage => ({
  tenantId: 'demo',
  subscriberId: 's1',
  text,
  channel: 'whatsapp',
  contactName: null,
  locale: null,
  contactToken: contactFields.tokenOf('s1'),
  receivedAt: new Date(),
});

/** A turn whose model records the contact's intent, a prospect by default, and `value` as their course. */
async function turn(text: string, value: string, reply: string, intent = 'prospect') {
  let step = 0;
  const model = fakeChatModel(() => {
    step += 1;
    const content: FakeContent[] =
      step === 1
        ? [
            ['intent', intent],
            ['course', value],
          ].map(([field, chosen], index) => ({
            type: 'tool-call',
            toolCallId: `call-${index}`,
            toolName: 'set_field',
            input: { field, value: chosen },
          }))
        : [
            {
              type: 'text',
              text: JSON.stringify({
                messages: [reply],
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
  }).handle(inbound(text));
  await out.afterResponse?.();
  return out;
}

/** The requests about the offering: its write, and its event. */
const offeringRequests = () =>
  api.calls.flatMap(({ body }) => {
    if (body.flow_ns === PICKED_NS) return ['event'];
    return body.field_name === 'course' ? [`course=${String(body.field_value)}`] : [];
  });

describe('a refused offering sends nothing, and spends no event (specs/060 V4)', () => {
  it('sends the event with the first write that something named', async () => {
    const out = await turn('I saw your page', 'foundation', 'Is it the foundation course?');
    expect(out.reply.messages).toEqual(['Is it the foundation course?']);
    expect(offeringRequests()).toEqual([]);

    // "Yes" names nothing: the agent's own last turn, read back, does (V2).
    await turn('yes', 'foundation', 'Lovely.');
    expect(offeringRequests()).toEqual(['course=foundation', 'event']);
  });

  it('records no trace of the refused write on the turn', async () => {
    await turn('I saw your page', 'foundation', 'Which one?');
    const rows = await db.query.turns.findMany();
    expect(JSON.stringify(rows.map(row => row.actions))).not.toContain('course');
    const [conversation] = await db.query.conversations.findMany();
    expect(conversation!.offering).toBeNull();
  });
});

describe('a live turn logs the refusal (specs/060 V9)', () => {
  it('names the conversation, the field and the value, never the contact’s text', async () => {
    const out = await turn('an invented sentence', 'advanced', 'Which one?');
    expect(logger.info).toHaveBeenCalledWith(
      { conversation: out.conversationId, tool: 'set_field', field: 'course', value: 'advanced' },
      'field value not named',
    );
    const lines = JSON.stringify([logger.info, logger.warn, logger.error].map(fn => fn.mock.calls));
    expect(lines).not.toContain('an invented sentence');
  });
});

describe('a live turn logs a call the gate refused (specs/012 V11)', () => {
  it('names the conversation, the call and the reason, never the contact’s text', async () => {
    const out = await turn('an invented sentence', 'advanced', 'Hello.', 'not_prospect');
    expect(logger.info).toHaveBeenCalledWith(
      {
        conversation: out.conversationId,
        tool: 'set_field',
        id: 'course',
        value: 'advanced',
        reason: 'not_prospect',
      },
      'tool call refused',
    );
    const lines = JSON.stringify([logger.info, logger.warn, logger.error].map(fn => fn.mock.calls));
    expect(lines).not.toContain('an invented sentence');
    const rows = await db.query.turns.findMany();
    expect(JSON.stringify(rows.map(row => row.actions))).not.toContain('course');
  });
});
