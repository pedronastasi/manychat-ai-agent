import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import { ManyChatHttpClient } from '../../src/channels/manychat/client.ts';
import type { InboundMessage } from '../../src/contracts/agent.ts';
import type { Database } from '../../src/db/client.ts';
import { OutboxWorker } from '../../src/outbox/worker.ts';
import { TurnHandler } from '../../src/turn/handler.ts';
import { createTestDatabase } from '../helpers/db.ts';
import { FakeContactFields, fakeManyChatApi } from '../helpers/manychat.ts';
import { fakeChatModel } from '../helpers/model.ts';
import type { FakeContent } from '../helpers/model.ts';
import { paymentTenant } from '../helpers/payment-turns.ts';

/**
 * specs/057-the-payment-message-is-built-from-the-catalog.md § Verification
 * items 11 and 13: the payment link the server sends from a recorded choice,
 * over the ManyChat HTTP boundary, through the real runner. The demo tenant
 * with invented payment methods and events.
 */

const PAYMENT_NS = 'content00000000000000_000004';
const CHECKOUT_NS = 'content00000000000000_000103';
const PICKED_NS = 'content00000000000000_000104';

const base = paymentTenant;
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

/** A turn whose model makes `calls` in one step, then replies with one message. */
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
  ['set_field', { field: 'payment_method', value: 'online_store' }],
  ['set_field', { field: 'funnel_stage', value: 'offered' }],
];
const REPLY = [
  'Perfect!\n\nPlease read the terms first:\nhttps://example.com/terms',
  'At the online store it is $405.50, in one payment.\nhttps://example.com/enrol/foundation',
  "I'm here if you need anything.",
];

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
  'setField payment_method=online_store',
  'setField funnel_stage=offered',
  `sendFlow ${PAYMENT_NS}`,
  'setField funnel_stage=link_sent',
  `sendFlow ${CHECKOUT_NS}`,
];

describe('a chosen method sends its link after the reply (specs/057 V11, V13)', () => {
  it('performs the turn’s staged actions, then the flow once, then link_sent', async () => {
    const out = await handler(PICKS, 'Perfect!').handle(inbound('the online store'));
    // The reply goes back in the response, before anything is asked of ManyChat.
    expect(out.reply.messages).toEqual(REPLY);
    expect(requests()).toEqual([]);

    await out.afterResponse?.();
    // One flow: specs/056 did not record the link the built reply carries.
    expect(requests()).toEqual(STAGED_THEN_LINK);
    const [recorded] = await agentTurns();
    expect(recorded!.actions?.filter(action => action.tool === 'send_flow')).toEqual([
      { tool: 'send_flow', id: 'enrolment_link', status: 'performed', origin: 'choice' },
    ]);
  });

  it('keeps that order behind a reply delivered through the outbox', async () => {
    const out = await handler(PICKS, 'Perfect!', 150).handle(inbound('the online store'));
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
    const written = made.filter(request => request.startsWith('setField ai_message='));
    expect(written).toEqual(REPLY.map(text => `setField ai_message=${text}`));
    expect(made.slice(-STAGED_THEN_LINK.length)).toEqual(STAGED_THEN_LINK);
  });

  it('is not sent again on the next turn, nor the message built again', async () => {
    const first = await handler(PICKS, 'Perfect!').handle(inbound('the online store'));
    await first.afterResponse?.();
    api.calls.length = 0;

    const second = await handler(
      [['set_field', { field: 'payment_method', value: 'online_store' }]],
      'It is further up in this chat.',
    ).handle(inbound('online, yes'));
    await second.afterResponse?.();
    expect(second.reply.messages).toEqual(['It is further up in this chat.']);
    expect(requests()).toEqual(['setField payment_method=online_store']);
  });

  it('warns through the turn’s logger when no offering is known', async () => {
    const picks = PICKS.filter(([, input]) => input.field !== 'course');
    const out = await handler(picks, 'For which course?').handle(inbound('the online store'));
    await out.afterResponse?.();
    expect(out.reply.messages).toEqual(['For which course?']);
    expect(requests().join()).not.toContain(PAYMENT_NS);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'online_store' }),
      'payment method chosen with no offering known, link not sent',
    );
  });
});
