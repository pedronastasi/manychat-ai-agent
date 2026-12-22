import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import type { AgentReply, InboundMessage } from '../../src/contracts/agent.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import { ConversationStore } from '../../src/conversation/store.ts';
import type { Database } from '../../src/db/client.ts';
import { nudges, turns } from '../../src/db/schema.ts';
import { NudgeWorker } from '../../src/nudge/worker.ts';
import { TurnHandler } from '../../src/turn/handler.ts';
import { TurnRecorder } from '../../src/turn/recorder.ts';
import { ActionStage } from '../../src/agent/tools.ts';
import { createTestDatabase } from '../helpers/db.ts';
import { FakeActions, FakeContactFields } from '../helpers/manychat.ts';
import { fakeChatModel } from '../helpers/model.ts';

/**
 * specs/055-the-server-decides-the-next-step-of-the-sale.md § Verification
 * item 5, and the parts of 6 the turn handler decides: what a turn records as
 * proposed, and what the next one makes of it. Runs against PGlite and the
 * demo tenant with steps declared.
 */

const tenant = loadTenantConfig('test/fixtures/config-steps');
const DAY_MS = 86_400_000;
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

let db: Database;
let close: () => Promise<void>;
let contactFields: FakeContactFields;
let store: ConversationStore;
let conversationId: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  contactFields = new FakeContactFields();
  store = new ConversationStore(db);
  ({ id: conversationId } = await store.startTurn({
    tenantId: 'demo',
    subscriberId: 's1',
    channel: 'whatsapp',
    idleResetHours: 24,
  }));
  // A foundation contact the sale has begun with: the brochure is next.
  await store.setOffering(conversationId, 'foundation');
  await store.recordAgentReply(conversationId, 'Good choice.', 'answered_inline', {
    bound: true,
    actions: [
      { tool: 'set_field', id: 'intent', value: 'prospect', status: 'performed' },
      { tool: 'set_field', id: 'funnel_stage', value: 'nurturing', status: 'performed' },
    ],
  });
});
afterEach(async () => {
  await close();
});

/** Each reply its own words: a repeated one is replaced by the closer (specs/013). */
let replies = 0;

/** The production runner over a model that answers `reply` and calls no tool. */
function modelAnswering(reply: Partial<AgentReply> = {}) {
  const prompts: string[] = [];
  const model = fakeChatModel(call => {
    prompts.push(JSON.stringify(call.messages.slice(1)));
    const text = JSON.stringify({
      messages: [`Answer number ${++replies}.`],
      escalate: false,
      escalation_reason: null,
      confidence: 0.9,
      closing_question: 'Would you like me to send it?',
      notes: null,
      ...reply,
    });
    return { content: [{ type: 'text', text }] };
  });
  const runner = new LangGraphRunner({
    model,
    modelSpec: 'mock:demo',
    config: () => tenant,
    maxOutputTokens: 500,
    temperature: 0,
  });
  return { runner, prompts };
}

/** One inbound turn, and the step the model was told and the one recorded. */
async function turn(reply?: Partial<AgentReply>, contactToken = contactFields.tokenOf('s1')) {
  const { runner, prompts } = modelAnswering(reply);
  const inbound: InboundMessage = {
    tenantId: 'demo',
    subscriberId: 's1',
    text: 'ok',
    channel: 'whatsapp',
    contactName: null,
    locale: null,
    contactToken,
    receivedAt: new Date(),
  };
  const handler = new TurnHandler({
    db,
    runner,
    rules: tenant.rules,
    tools: tenant.tools,
    logger,
    raceDeadlineMs: 5000,
    modelAbortMs: 5000,
    tokenWriter: contactFields,
    tokensEnforced: true,
    actions: new FakeActions(),
  });
  const out = await handler.handle(inbound);
  await out.afterResponse?.();
  const rows = await db.query.turns.findMany({
    where: eq(turns.role, 'agent'),
    orderBy: (table, { asc }) => [asc(table.seq)],
  });
  return { told: /NEXT STEP: ([a-z_]+)\./.exec(prompts[0]!)?.[1], recorded: rows.at(-1)!.step };
}

describe('a step proposed twice is passed over (specs/055 V5)', () => {
  it('on the third turn, and is proposed again once those turns leave the window', async () => {
    expect(await turn()).toEqual({ told: 'brochure', recorded: 'brochure' });
    expect(await turn()).toEqual({ told: 'brochure', recorded: 'brochure' });
    expect(await turn()).toEqual({ told: 'price', recorded: 'price' });

    const past = new Date(Date.now() - (tenant.rules.historyDays + 1) * DAY_MS);
    await db.update(turns).set({ createdAt: past }).where(eq(turns.step, 'brochure'));
    expect((await turn()).told).toBe('brochure');
  });

  it('does not count a turn that escalated or closed with no question', async () => {
    const handedOff = { escalate: true, escalation_reason: 'complaint' as const };
    expect(await turn({ ...handedOff, closing_question: null })).toEqual({
      told: 'brochure',
      recorded: null,
    });
    // Below the threshold the guardrails escalate it, whatever it closed with.
    expect((await turn({ confidence: 0.1 })).recorded).toBeNull();
    expect((await turn({ closing_question: null })).recorded).toBeNull();
    expect((await turn()).told).toBe('brochure');
  });

  it('does not count a reply dropped because the contact kept writing', async () => {
    const { runner } = modelAnswering();
    const recorder = new TurnRecorder(
      { store } as unknown as ConstructorParameters<typeof TurnRecorder>[0],
      {
        conversationId,
        tenantId: 'demo',
        bound: true,
        logger,
        stage: new ActionStage(),
      },
    );
    const result = await runner.run({
      text: 'ok',
      history: [],
      contact: {
        sentFlows: new Set(),
        intent: 'prospect',
        offering: 'foundation',
      },
    });
    expect(result.step).toBe('brochure');
    const rowOf = async (outcome: 'superseded' | 'deferred') => {
      const id = await recorder.recordReply(result, outcome);
      return db.query.turns.findFirst({ where: eq(turns.id, id) });
    };
    expect((await rowOf('superseded'))!.step).toBeNull();
    expect((await rowOf('deferred'))!.step).toBe('brochure');
  });

  it('counts a nudge turn like any other', async () => {
    await store.recordUserMessage(conversationId, 'let me think', {
      bound: true,
      channel: 'whatsapp',
    });
    await db.insert(nudges).values({ conversationId, dueAt: new Date(Date.now() - 1000) });
    const { runner, prompts } = modelAnswering();
    const worker = new NudgeWorker({
      db,
      runner,
      config: () => tenant,
      contacts: { readContact: () => Promise.resolve({ tags: [], custom_fields: [] }) },
      logger,
      modelAbortMs: 5000,
    });
    expect(await worker.drainOnce()).toEqual(['sent']);
    expect(prompts[0]).toContain('NEXT STEP: brochure.');
    const sent = await db.query.turns.findFirst({ where: eq(turns.outcome, 'nudge_sent') });
    expect(sent!.step).toBe('brochure');
  });
});

describe('an unbound turn while tokens are enforced (specs/055 V6)', () => {
  it('is told no step and records none', async () => {
    await turn();
    expect(await turn(undefined, 'not-their-token')).toEqual({ told: undefined, recorded: null });
  });
});
