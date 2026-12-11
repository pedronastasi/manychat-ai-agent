import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { ModelCall, FakeContent } from '../helpers/model.ts';
import { fakeChatModel } from '../helpers/model.ts';
import { createTestDatabase } from '../helpers/db.ts';
import { FakeActions, FakeContactFields } from '../helpers/manychat.ts';
import type { Database } from '../../src/db/client.ts';
import { TurnHandler } from '../../src/turn/handler.ts';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import { NO_TOOLS } from '../../src/contracts/config.ts';
import type { InboundMessage } from '../../src/contracts/agent.ts';
import { Plugins } from '../../src/plugins/plugins.ts';
import type { HostLogger } from '../../src/plugins/plugins.ts';
import type { AnyReadTool } from '../../src/plugins/api.ts';

/**
 * specs/054-a-read-about-nothing-of-the-contact-runs-on-every-turn.md §
 * Verification item 2, through the real runner, turn handler and database, on
 * a contact's first message while tokens are enforced: a turn that does not
 * read history. Every value is invented (C1).
 */

const tenant = { ...loadTenantConfig('test/fixtures/config'), tools: NO_TOOLS };
const logger: HostLogger = { info: () => {}, warn: () => {}, error: () => {} };

const performed: string[] = [];
function tool(name: string, contact?: boolean): AnyReadTool {
  return {
    name,
    description: 'An invented lookup.',
    parameters: { query: { type: 'query', maxLength: 80 } },
    result: { found: { type: 'boolean' } },
    ...(contact === undefined ? {} : { contact }),
    read: () => {
      performed.push(name);
      return { found: true };
    },
  };
}

const plugins = new Plugins(
  [
    { plugin: 'example-pages', tool: tool('page_lookup', false) },
    { plugin: 'example-pages', tool: tool('order_lookup') },
  ],
  ['example-pages'],
);

const ANSWER = {
  messages: ['That invented page teaches the foundation course.'],
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: 'Shall I tell you more?',
};

/** Calls the contact-free read on the first step, and answers after it. */
function model() {
  const calls: ModelCall[] = [];
  const mock = fakeChatModel(async (options: ModelCall) => {
    const step = calls.length;
    calls.push(options);
    const read: FakeContent = {
      type: 'tool-call',
      toolCallId: `read-${step}`,
      toolName: 'page_lookup',
      input: JSON.stringify({ query: 'invented page' }),
    };
    const reads = step === 0 && (options.tools ?? []).length > 0;
    return {
      content: reads ? [read] : [{ type: 'text', text: JSON.stringify(ANSWER) }],
      finishReason: reads
        ? { unified: 'tool-calls' as const, raw: 'tool_use' }
        : { unified: 'stop' as const, raw: 'end_turn' },
      usage: {
        inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 20, text: 20, reasoning: 0 },
      },
      warnings: [],
    };
  });
  return { model: mock, calls };
}

let db: Database;
let close: () => Promise<void>;
beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  performed.length = 0;
});
afterEach(async () => {
  await close();
});

const firstMessage: InboundMessage = {
  tenantId: 'demo',
  subscriberId: '5550000000054',
  text: 'what does this invented page teach?',
  channel: 'whatsapp',
  contactName: null,
  locale: null,
  contactToken: null,
  receivedAt: new Date(),
};

describe('a contact-free read on a turn that does not read history (specs/054 V2)', () => {
  it('is offered and performed on a first message, and the contact read is not offered', async () => {
    const { model: languageModel, calls } = model();
    const runner = new LangGraphRunner({
      model: languageModel,
      modelSpec: 'mock:demo',
      config: () => tenant,
      maxOutputTokens: 400,
      temperature: 0.3,
      plugins,
    });
    const handler = new TurnHandler({
      db,
      runner,
      rules: tenant.rules,
      tools: tenant.tools,
      raceDeadlineMs: 8000,
      modelAbortMs: 30_000,
      logger,
      tokenWriter: new FakeContactFields(),
      tokensEnforced: true,
      actions: plugins.performer(new FakeActions(), logger),
      plugins,
    });

    const out = await handler.handle(firstMessage);
    expect(out.outcome).toBe('answered_inline');

    const offered = (calls[0]!.tools ?? []).map(entry => entry.name);
    expect(offered).toContain('page_lookup');
    expect(offered).not.toContain('order_lookup');
    expect(performed).toEqual(['page_lookup']);

    const agentTurn = (await db.query.turns.findMany()).find(turn => turn.role === 'agent');
    expect(agentTurn!.reads).toEqual([
      expect.objectContaining({ plugin: 'example-pages', tool: 'page_lookup', available: true }),
    ]);
  });
});
