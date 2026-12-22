import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import { ManyChatHttpClient } from '../../src/channels/manychat/client.ts';
import type { InboundMessage } from '../../src/contracts/agent.ts';
import type { Database } from '../../src/db/client.ts';
import { OutboxWorker } from '../../src/outbox/worker.ts';
import { TurnHandler } from '../../src/turn/handler.ts';
import { createTestDatabase } from '../helpers/db.ts';
import { FakeContactFields, fakeManyChatApi, manychatAnswer } from '../helpers/manychat.ts';
import { fakeChatModel } from '../helpers/model.ts';
import type { FakeContent } from '../helpers/model.ts';
import { silentTenant } from '../helpers/silent-payment-turns.ts';

/**
 * specs/056-a-link-in-the-reply-is-recorded-by-the-server.md § Verification
 * item 5: the server's own payment-link record, over the ManyChat HTTP
 * boundary, through the real runner. The demo tenant with its payment-link
 * flow silent, and invented events.
 */

const PAYMENT_NS = 'content00000000000000_000004';
const CHECKOUT_NS = 'content00000000000000_000103';
const PICKED_NS = 'content00000000000000_000104';

const base = silentTenant();
const tenant = {
  ...base,
  tools: {
    ...base.tools!,
    events: [
      { id: 'checkout_started', stage: 'link_sent' as const, flowNs: CHECKOUT_NS },
      { id: 'offering_picked', onOffering: true as const, flowNs: PICKED_NS },
    ],
  },
};

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

let db: Database;
let close: () => Promise<void>;
let contactFields: FakeContactFields;
let api: ReturnType<typeof fakeManyChatApi>;
let client: ManyChatHttpClient;
beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  contactFields = new FakeContactFields();
  api = fakeManyChatApi();
  client = new ManyChatHttpClient({
    apiToken: 'test-token',
    baseUrl: 'https://api.example.com',
    replyField: 'ai_message',
    replyFlowNs: 'reply_flow',
    tokenField: 'ai_token',
    fetchImpl: api.fetch,
  });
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

type Call = [tool: string, input: Record<string, unknown>];

/** A turn whose model makes `calls` in one step, then writes the link without the flow. */
function handler(calls: Call[], message: string, delayMs = 0) {
  let step = 0;
  const model = fakeChatModel(async () => {
    step += 1;
    if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs));
    const content: FakeContent[] =
      step === 1 && calls.length > 0
        ? calls.map(([toolName, input], index) => ({
            type: 'tool-call',
            toolCallId: `call-${index}`,
            toolName,
            input,
          }))
        : [
            {
              type: 'text',
              text: JSON.stringify({
                messages: [message],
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
  return new TurnHandler({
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
    raceDeadlineMs: delayMs ? 100 : 5000,
    modelAbortMs: 10_000,
    tokenWriter: contactFields,
    tokensEnforced: true,
    actions: client,
  });
}

const PICKS: Call[] = [
  ['set_field', { field: 'intent', value: 'prospect' }],
  ['set_field', { field: 'course', value: 'foundation' }],
  ['set_field', { field: 'funnel_stage', value: 'offered' }],
];
const LINK = 'Enrol here: https://example.com/enrol/foundation';

/** Every ManyChat request, as `endpoint target`. */
const requests = () =>
  api.calls.map(call =>
    call.path === '/fb/sending/sendFlow'
      ? `sendFlow ${String(call.body.flow_ns)}`
      : `setField ${String(call.body.field_name)}=${String(call.body.field_value)}`,
  );

const agentTurns = async () =>
  (await db.query.turns.findMany({ orderBy: (table, { asc }) => [asc(table.seq)] })).filter(
    entry => entry.role === 'agent',
  );

const STAGED_THEN_LINK = [
  'setField intent=prospect',
  'setField course=foundation',
  `sendFlow ${PICKED_NS}`,
  'setField funnel_stage=offered',
  `sendFlow ${PAYMENT_NS}`,
  'setField funnel_stage=link_sent',
  `sendFlow ${CHECKOUT_NS}`,
];

describe('a link in the reply is recorded after the reply (specs/056 V5)', () => {
  it('performs the turn’s staged actions, then the flow, then link_sent', async () => {
    const out = await handler(PICKS, LINK).handle(inbound('on the website'));
    // The reply goes back in the response, before anything is asked of ManyChat.
    expect(out.reply.messages).toEqual([LINK]);
    expect(requests()).toEqual([]);

    await out.afterResponse?.();
    expect(requests()).toEqual(STAGED_THEN_LINK);
    const [recorded] = await agentTurns();
    expect(recorded!.actions).toContainEqual({
      tool: 'send_flow',
      id: 'enrolment_link',
      status: 'performed',
      origin: 'reply',
    });
  });

  it('keeps that order behind a reply delivered through the outbox', async () => {
    const out = await handler(PICKS, LINK, 150).handle(inbound('on the website'));
    expect(out.outcome).toBe('deferred');
    await vi.waitFor(
      async () =>
        expect((await db.query.outbox.findMany()).filter(row => row.kind === 'reply')).toHaveLength(
          1,
        ),
      { timeout: 5000 },
    );
    expect(requests()).toEqual([]);

    await new OutboxWorker({ db, client, logger }).drainOnce();
    const made = requests();
    expect(made[0]).toBe(`setField ai_message=${LINK}`);
    expect(made.slice(-STAGED_THEN_LINK.length)).toEqual(STAGED_THEN_LINK);
  });

  it('writes no stage when the flow fails, and leaves the reply as it was', async () => {
    api.state.respond = init =>
      Promise.resolve(
        (JSON.parse(String(init.body)) as { flow_ns?: string }).flow_ns === PAYMENT_NS
          ? manychatAnswer(400, '{"status":"error","message":"refused"}')
          : manychatAnswer(),
      );
    const out = await handler(PICKS, LINK).handle(inbound('on the website'));
    await out.afterResponse?.();

    expect(out.reply.messages).toEqual([LINK]);
    expect(requests()).toEqual(STAGED_THEN_LINK.slice(0, -2));
  });

  it('sends nothing more for a second reply with the link', async () => {
    const first = await handler(PICKS, LINK).handle(inbound('on the website'));
    await first.afterResponse?.();
    api.calls.length = 0;

    // Other words, or the repetition guardrail would replace the reply.
    const again = 'Of course, once more: https://example.com/enrol/foundation';
    const second = await handler([], again).handle(inbound('send it again?'));
    await second.afterResponse?.();
    expect(second.reply.messages).toEqual([again]);
    expect(requests()).toEqual([]);
  });
});
