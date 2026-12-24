import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type { AgentResult, AgentRunner } from '../../src/agent/runner.ts';
import { escalationReply } from '../../src/agent/guardrails.ts';
import { ManyChatHttpClient } from '../../src/channels/manychat/client.ts';
import { ConfigStore, loadEnv, loadTenantConfig } from '../../src/config/loader.ts';
import type { TenantConfig } from '../../src/config/loader.ts';
import type { ActionRecord, EscalationReason, TurnOutcome } from '../../src/contracts/agent.ts';
import type { Env } from '../../src/contracts/config.ts';
import type { Database } from '../../src/db/client.ts';
import { conversations, learningRuns, nudges, setups, turns } from '../../src/db/schema.ts';
import type { Analyst } from '../../src/learning/analyst.ts';
import { LearningJob } from '../../src/learning/job.ts';
import { buildReport, runMetricsReport } from '../../src/metrics/command.ts';
import type { ReportDeps, ReportOptions } from '../../src/metrics/command.ts';
import { purchaseLookup } from '../../src/metrics/purchases.ts';
import type { ContactRecords, PurchaseLookup } from '../../src/metrics/purchases.ts';
import { formatReport } from '../../src/metrics/report.ts';
import { Setups, SETUP_RETRY_MS } from '../../src/metrics/setup.ts';
import { NudgeWorker } from '../../src/nudge/worker.ts';
import { buildServer } from '../../src/server.ts';
import { plainReply } from '../../src/turn/replies.ts';
import { createTestDatabase } from '../helpers/db.ts';
import { fakeManyChatApi } from '../helpers/manychat.ts';

/**
 * specs/059-a-change-is-judged-offline-then-watched.md § Verification, against
 * PGlite, with ManyChat and the tenant's sales system faked at their HTTP
 * boundaries. Every contact, phone number, message and purchase is invented (C1).
 */

const TENANT = 'demo';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SECRET = 'a'.repeat(32);
const TOKEN = 'p'.repeat(32);
const URL_ = 'https://sales.example.com/purchases';
const FIXTURE = 'test/fixtures/config';

const env = loadEnv({
  AGENT_MODEL: 'mock:demo',
  PUBLIC_BASE_URL: 'https://agent.example.com',
  MANYCHAT_SHARED_SECRET: SECRET,
  MANYCHAT_API_TOKEN: 'tok',
  DATABASE_URL: 'postgres://unused',
  TENANT_ID: TENANT,
  LOG_LEVEL: 'fatal',
});

const fixture = loadTenantConfig(FIXTURE);
const METRICS = { timeZone: 'America/New_York', paidWithinDays: 14 };
const tenant: TenantConfig = { ...fixture, rules: { ...fixture.rules, metrics: METRICS } };

let db: Database;
let close: () => Promise<void>;
beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  await close();
});

/* ---------------------------------------------------------------- the setup */

const answer = (overrides: Partial<AgentResult> = {}): AgentResult => ({
  reply: { ...plainReply(['The next intake opens in spring.']), confidence: 0.9 },
  model: 'mock:demo',
  usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, costUsd: 0.001 },
  interventions: [],
  latencyMs: 5,
  toolsOffered: true,
  ...overrides,
});

describe('every agent turn records its setup (specs/059 V1)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'agent-setup-'));
    cpSync(FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const logger = { warn: vi.fn(), info: vi.fn(), error: vi.fn() };
  const agentTurns = () => db.select().from(turns).where(eq(turns.role, 'agent'));

  async function serving(runner: AgentRunner, setupsOf: Setups, configStore: ConfigStore) {
    const { app } = await buildServer({
      env,
      db,
      configStore,
      runner,
      setups: setupsOf,
      manychatFetch: fakeManyChatApi().fetch,
    });
    await app.ready();
    const post = (subscriber: string, text: string) =>
      app.inject({
        method: 'POST',
        url: '/v1/channels/manychat/message',
        headers: { authorization: `Bearer ${SECRET}` },
        payload: { subscriber_id: subscriber, text },
      });
    return { app, post };
  }

  it('on a model turn, a precheck and a nudge, and another one after a changed reload', async () => {
    const configStore = new ConfigStore(dir);
    const own = new Setups({ db, env, files: () => configStore.files(), logger });
    const { app, post } = await serving({ run: async () => answer() }, own, configStore);
    const first = own.current().id;
    await post('1', 'when does it start?');
    await post('2', 'I want a refund');

    writeFileSync(join(dir, 'prompt.md'), 'A changed persona for the demo academy.');
    expect(configStore.reload()).toEqual({ ok: true });
    const second = own.current().id;
    expect(second).not.toBe(first);
    await post('3', 'when does it start?');

    const [{ id: conversationId }] = (await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.subscriberId, '3'))) as [{ id: string }];
    await db.delete(nudges);
    await db.insert(nudges).values({ conversationId, dueAt: new Date(Date.now() - 1000) });
    const worker = new NudgeWorker({
      db,
      runner: { run: async () => answer() },
      config: () => tenant,
      contacts: { readContact: () => Promise.resolve({ tags: [], custom_fields: [] }) },
      logger,
      modelAbortMs: 5000,
      setups: own,
    });
    expect(await worker.drainOnce()).toEqual(['sent']);

    const rows = await agentTurns();
    expect(rows.map(row => [row.outcome, row.setupId]).sort()).toEqual(
      [
        ['answered_inline', first],
        ['escalated_precheck', first],
        ['answered_inline', second],
        ['nudge_sent', second],
      ].sort(),
    );
    await app.close();
  });

  it('gives another id for a prompt, price, model or version, and the same for no change', () => {
    const idOf = (over: Partial<Env> = {}, version = '1.0.0') => {
      const store = new ConfigStore(dir);
      const opts = { db, files: () => store.files(), logger, version };
      return new Setups({ ...opts, env: { ...env, ...over } }).current().id;
    };
    const base = idOf();
    expect(idOf()).toBe(base);
    const ids = [idOf({ AGENT_MODEL: 'mock:other' }), idOf({}, '1.0.1')];
    const catalog = readFileSync(join(dir, 'catalog.json'), 'utf8');
    writeFileSync(join(dir, 'catalog.json'), catalog.replace(/"amount": \d+/, '"amount": 12300'));
    expect(readFileSync(join(dir, 'catalog.json'), 'utf8')).not.toBe(catalog);
    ids.push(idOf());
    writeFileSync(join(dir, 'catalog.json'), catalog);
    writeFileSync(join(dir, 'prompt.md'), 'Another persona.');
    ids.push(idOf());
    expect(new Set([base, ...ids]).size).toBe(5);
  });

  it('keeps the id through a reload that changed nothing, or only plugins.json', () => {
    const store = new ConfigStore(dir);
    const own = new Setups({ db, env, files: () => store.files(), logger });
    const before = own.current().id;
    store.reload();
    expect(own.current().id).toBe(before);
    // Plugins load at boot alone, so this one is not in force yet.
    writeFileSync(join(dir, 'plugins.json'), '{"plugins":[]}');
    store.reload();
    expect(own.current().id).toBe(before);
  });

  it('stores one row per setup, with no text from config/', async () => {
    const store = new ConfigStore(dir);
    const own = new Setups({ db, env, files: () => store.files(), logger });
    await own.save();
    await own.save();
    const rows = await db.select().from(setups);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: own.current().id, tenantId: TENANT });
    const files = Object.values(rows[0]!.files as Record<string, string | null>);
    for (const hash of files) expect(hash ?? 'f'.repeat(64)).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.model).toEqual({
      spec: 'mock:demo',
      reasoningEffort: null,
      temperature: env.AGENT_TEMPERATURE,
      maxOutputTokens: env.AGENT_MAX_OUTPUT_TOKENS,
    });
  });

  it('stops no turn when the row cannot be written, warns and tries again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const warn = vi.fn();
    const store = new ConfigStore(dir);
    const working = db.insert.bind(db);
    let down = true;
    const failing = {
      insert: (table: never) => {
        if (down) throw new Error('the database is away');
        return working(table);
      },
    } as unknown as Database;
    const own = new Setups({ db: failing, env, files: () => store.files(), logger: { warn } });
    await own.save();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(await db.select().from(setups)).toHaveLength(0);
    vi.useRealTimers();

    const { app, post } = await serving({ run: async () => answer() }, own, store);
    expect((await post('9', 'when does it start?')).statusCode).toBe(200);
    expect((await agentTurns())[0]!.setupId).toBe(own.current().id);
    await app.close();
    own.stop();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const retried = new Setups({ db: failing, env, files: () => store.files(), logger: { warn } });
    await retried.save();
    down = false;
    await vi.advanceTimersByTimeAsync(SETUP_RETRY_MS);
    vi.useRealTimers();
    await vi.waitFor(async () => expect(await db.select().from(setups)).toHaveLength(1));
    retried.stop();
  });

  it('records why a turn escalated, and null on every other (specs/059 V2)', async () => {
    const store = new ConfigStore(dir);
    const own = new Setups({ db, env, files: () => store.files(), logger });
    const byText: AgentRunner = {
      run: async ({ text }) => {
        if (text === 'break') throw new Error('provider down');
        return text === 'odd'
          ? answer({ reply: escalationReply('out_of_scope', 'A person.'), escalatedBy: 'model' })
          : answer();
      },
    };
    const { app, post } = await serving(byText, own, store);
    await post('1', 'I want a refund');
    await post('2', 'odd');
    await post('3', 'when does it start?');
    await post('4', 'break');
    const reasons = Object.fromEntries(
      (await agentTurns()).map(row => [row.outcome, row.escalationReason]),
    );
    expect(reasons).toEqual({
      escalated_precheck: expect.any(String),
      escalated_model: 'out_of_scope',
      answered_inline: null,
      error: 'low_confidence',
    });
    await app.close();
  });
});

/* --------------------------------------------------------------- the report */

/** A Wednesday. The last full weeks in New York start 2026-02-23 and 2026-03-02. */
const NOW = new Date('2026-03-11T15:00:00Z');
const WEEK_1 = new Date('2026-02-23T15:00:00Z');
const WEEK_2 = new Date('2026-03-03T15:00:00Z');
const SETUP_A = 'a'.repeat(64);
const SETUP_B = 'b'.repeat(64);

const set = (id: string, value: string): ActionRecord => ({
  tool: 'set_field',
  id,
  value,
  status: 'performed',
});
const PROSPECT = set('intent', 'prospect');
const OFFERED = set('funnel_stage', 'offered');
const LINK: ActionRecord = { tool: 'send_flow', id: 'enrolment_link', status: 'performed' };

interface Reply {
  /** Hours after the first message. */
  after?: number;
  actions?: ActionRecord[];
  setup?: string | null;
  reason?: EscalationReason;
  outcome?: TurnOutcome;
  cost?: number;
  latencyMs?: number;
}

async function contact(subscriberId: string, wrote: Date, replies: Reply[] = [{}]) {
  const [row] = await db
    .insert(conversations)
    .values({ tenantId: TENANT, subscriberId, channel: 'whatsapp' })
    .returning({ id: conversations.id });
  const conversationId = row!.id;
  await db.insert(turns).values({
    conversationId,
    role: 'user',
    text: `Private message of ${subscriberId}`,
    createdAt: wrote,
  });
  for (const reply of replies) {
    await db.insert(turns).values({
      conversationId,
      role: 'agent',
      text: 'Private answer.',
      createdAt: new Date(wrote.getTime() + (reply.after ?? 0) * HOUR),
      outcome: reply.outcome ?? (reply.reason ? 'escalated_model' : 'answered_inline'),
      actions: reply.actions ?? [],
      model: 'mock:demo',
      setupId: reply.setup === undefined ? SETUP_A : reply.setup,
      escalationReason: reply.reason ?? null,
      costUsd: String(reply.cost ?? 0),
      latencyMs: reply.latencyMs ?? 1_000,
    });
  }
}

interface Sale {
  /** The contact ids the tenant's system links it to by itself. */
  id?: string;
  /** Or the number it was bought with. */
  phone?: string;
  at: Date;
  item?: string;
}
interface Asked {
  from: string;
  to: string;
  contacts: { id: string; phone?: string }[];
}

/** The tenant's sales system at its HTTP boundary, answering from invented sales. */
function salesSystem(
  sales: Sale[] = [],
  respond?: (call: number, init: RequestInit) => Promise<Response> | undefined,
) {
  const requests: Asked[] = [];
  const headers: Headers[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    expect(url).toBe(URL_);
    const asked = JSON.parse(String(init.body)) as Asked;
    requests.push(asked);
    headers.push(new Headers(init.headers));
    const instead = respond?.(requests.length, init);
    if (instead) return instead;
    const within = sales.filter(
      sale => sale.at >= new Date(asked.from) && sale.at < new Date(asked.to),
    );
    return Response.json({
      purchases: asked.contacts.flatMap(({ id, phone }) =>
        sales
          .filter(sale => sale.id === id || (phone !== undefined && sale.phone === phone))
          .map(sale => ({
            contactId: id,
            purchasedAt: sale.at.toISOString(),
            item: sale.item ?? 'foundation',
          })),
      ),
      totals: {
        purchases: within.length,
        unlinked: within.filter(sale => sale.id === undefined && sale.phone === undefined).length,
      },
    });
  }) as unknown as typeof fetch;
  return { fetchImpl, requests, headers };
}

/** ManyChat's contact records: phones and tags by contact id. */
function records(
  phones: Record<string, string> = {},
  tags: Record<string, string[]> = {},
): ContactRecords & { phoneReads: string[] } {
  const phoneReads: string[] = [];
  return {
    phoneReads,
    readPhone: id => {
      phoneReads.push(id);
      return Promise.resolve(phones[id] ?? null);
    },
    readContact: id => Promise.resolve({ tags: tags[id] ?? [], custom_fields: [] }),
  };
}

const noPace = () => Promise.resolve();
const lookup = (
  system: ReturnType<typeof salesSystem>,
  phones: ContactRecords = records(),
  timeoutMs?: number,
): PurchaseLookup =>
  purchaseLookup({
    url: URL_,
    token: TOKEN,
    phones,
    fetchImpl: system.fetchImpl,
    pace: noPace,
    timeoutMs,
  });

const depsOf = (over: Partial<ReportDeps> = {}): ReportDeps => ({
  db,
  tenantId: TENANT,
  config: tenant,
  contacts: records(),
  purchases: undefined,
  pace: noPace,
  ...over,
});
const report = (over: Partial<ReportDeps> = {}, options: Partial<ReportOptions> = {}) =>
  buildReport(depsOf(over), { weeks: 2, bySetup: false, compare: false, ...options }, NOW);

const later = (from: Date, days: number) => new Date(from.getTime() + days * DAY);

describe('a payment link sent from the choice (specs/057 V13)', () => {
  it('counts in the "Link sent" line, and only once performed', async () => {
    const fromChoice: ActionRecord = { ...LINK, origin: 'choice' };
    await contact('chose', WEEK_1, [{ actions: [PROSPECT, fromChoice] }]);
    await contact('failed', WEEK_1, [{ actions: [PROSPECT, { ...fromChoice, status: 'failed' }] }]);
    await contact('never', WEEK_1, [{ actions: [PROSPECT] }]);
    const { rows } = await report();
    expect(rows[0]!.row).toMatchObject({ linkSent: { count: 1, of: 3 } });
  });
});

describe('each line of the funnel (specs/059 V5)', () => {
  it('counts each contact in the week of their first message, once a line', async () => {
    // Every lifecycle of the table, in the first week.
    await contact('paid', WEEK_1, [
      { actions: [PROSPECT, OFFERED], cost: 0.01, latencyMs: 1_000 },
      { after: 1, actions: [LINK, PROSPECT], cost: 0.03, latencyMs: 3_000 },
    ]);
    await contact('bought-before', WEEK_1, [{ actions: [PROSPECT] }]);
    await contact('bought-between', WEEK_1, [{}, { after: 36, actions: [PROSPECT] }]);
    await contact('bought-late', WEEK_1, [{ actions: [PROSPECT] }]);
    await contact('never-recorded', WEEK_1);
    await contact('failed-write', WEEK_1, [{ actions: [{ ...PROSPECT, status: 'failed' }] }]);
    await contact('two-items', WEEK_1, [{ actions: [PROSPECT, set('funnel_stage', 'link_sent')] }]);
    // And in the second, one whose window has not closed.
    await contact('open', WEEK_2, [{ actions: [PROSPECT] }]);
    // Sunday 23:30 in New York is Monday 04:30 in UTC.
    await contact('midnight', new Date('2026-03-02T04:30:00Z'));

    const system = salesSystem([
      { id: 'paid', at: later(WEEK_1, 3) },
      { id: 'bought-before', at: later(WEEK_1, -30) },
      { id: 'bought-between', at: later(WEEK_1, 1) },
      { id: 'bought-late', at: later(WEEK_1, 14.5) },
      { id: 'never-recorded', at: later(WEEK_1, 1) },
      { id: 'two-items', at: later(WEEK_1, 2), item: 'foundation' },
      { id: 'two-items', at: later(WEEK_1, 2), item: 'advanced' },
    ]);
    const { rows, total } = await report({ purchases: lookup(system) });

    expect(rows.map(({ title }) => title)).toEqual(['Week of 2026-02-23', 'Week of 2026-03-02']);
    const [first, second] = rows.map(({ row }) => row);
    expect(first).toMatchObject({
      contacts: 8,
      prospects: { count: 4, of: 8 },
      priceGiven: { count: 2, of: 4 },
      linkSent: { count: 1, of: 4 },
      paid: { count: 3, of: 4 },
      alreadyBought: 1,
      open: false,
    });
    const paid = first!.paid;
    expect(typeof paid === 'string' ? paid : Object.fromEntries(paid.by)).toEqual({
      foundation: 3,
      advanced: 1,
    });
    expect(first!.costPerContactUsd).toBeCloseTo(0.04 / 8);
    expect([...first!.latenciesMs].sort()).toEqual([...Array(9).fill(1_000), 3_000]);
    expect(second).toMatchObject({
      contacts: 1,
      prospects: { count: 1, of: 1 },
      paid: { count: 0, of: 1 },
      open: true,
    });
    expect(total).toMatchObject({ contacts: 9, prospects: { count: 5, of: 9 }, open: true });
  });

  it('takes a purchase up to the last moment of the window, and none after', async () => {
    await contact('at-close', WEEK_1, [{ after: 2, actions: [PROSPECT] }]);
    await contact('just-after', WEEK_1, [{ after: 2, actions: [PROSPECT] }]);
    const closes = later(WEEK_1, 14).getTime() + 2 * HOUR;
    const system = salesSystem([
      { id: 'at-close', at: new Date(closes) },
      { id: 'just-after', at: new Date(closes + 1) },
    ]);
    const { total } = await report({ purchases: lookup(system) });
    expect(total.paid).toMatchObject({ count: 1, of: 2 });
  });

  it('counts a handoff once in the line, and once under each reason', async () => {
    await contact('twice', WEEK_1, [
      { reason: 'complaint' },
      { reason: 'complaint', after: 1 },
      { reason: 'out_of_scope', after: 2 },
    ]);
    await contact('none', WEEK_1);
    const { total } = await report();
    expect(total.handedOff).toMatchObject({ count: 1, of: 2 });
    expect(Object.fromEntries(total.handedOff.by)).toEqual({ complaint: 1, out_of_scope: 1 });
    expect(formatReport(await report()).join('\n')).toContain('can be under several reasons');
  });

  it('counts one with two prospect writes from the first', async () => {
    await contact('two-writes', WEEK_1, [
      { actions: [PROSPECT] },
      { after: 24 * 10, actions: [PROSPECT] },
    ]);
    const system = salesSystem([{ id: 'two-writes', at: later(WEEK_1, 20) }]);
    const { total } = await report({ purchases: lookup(system) });
    expect(total).toMatchObject({ prospects: { count: 1, of: 1 }, paid: { count: 0, of: 1 } });
  });
});

describe('by setup (specs/059 V6)', () => {
  it('counts each contact once, and adds up to the total', async () => {
    for (const [id, version] of [
      [SETUP_A, '1.0.0'],
      [SETUP_B, '1.1.0'],
    ] as const) {
      await db.insert(setups).values({
        tenantId: TENANT,
        id,
        agentVersion: version,
        model: { spec: 'mock:demo', reasoningEffort: null, temperature: 0, maxOutputTokens: 1 },
        files: new ConfigStore(FIXTURE).files(),
        firstSeenAt: version === '1.0.0' ? later(WEEK_1, -9) : WEEK_1,
      });
    }
    await contact('moved', WEEK_1, [
      { setup: SETUP_A },
      { after: 1, setup: SETUP_B, actions: [PROSPECT] },
    ]);
    await contact('buyer', WEEK_1, [
      { setup: SETUP_A },
      { after: 1, setup: SETUP_B, actions: [PROSPECT] },
    ]);
    await contact('stayed', WEEK_1, [{ setup: SETUP_A }, { after: 1, setup: SETUP_B }]);
    await contact('unanswered', WEEK_1, []);
    await contact('old', WEEK_1, [{ setup: null, outcome: 'escalated_model' }]);
    await contact('unwritten', WEEK_1, [{ setup: 'c'.repeat(64) }]);
    const system = salesSystem([{ id: 'buyer', at: later(WEEK_1, -5) }]);
    const built = await report({ purchases: lookup(system) }, { bySetup: true });

    expect(built.rows.map(({ title, row }) => [title, row.contacts, row.otherSetup])).toEqual([
      [expect.stringMatching(/^Setup aaaaaaaa {3}agent 1\.0\.0, mock:demo/), 1, 1],
      [expect.stringMatching(/^Setup bbbbbbbb {3}agent 1\.1\.0/), 2, 0],
      ['Setup cccccccc', 1, 0],
      ['Setup: unrecorded', 1, 0],
      ['Setup: no agent turn', 1, 0],
    ]);
    expect(built.rows[1]!.row).toMatchObject({ prospects: { count: 1, of: 2 }, alreadyBought: 1 });
    const sum = built.rows.reduce((total, { row }) => total + row.contacts, 0);
    expect(sum).toBe(built.total.contacts);
    expect(Object.fromEntries(built.total.handedOff.by)).toEqual({ unrecorded: 1 });
    expect(formatReport(built).join('\n')).toMatch(/Other setup later +1 of 1/);
  });
});

describe('purchases from the sales system (specs/059 V8)', () => {
  it('asks with the token about prospects alone, by id and then by phone, and never by name', async () => {
    await contact('1001', WEEK_1, [{ actions: [PROSPECT] }]);
    await contact('1002', WEEK_1, [{ actions: [PROSPECT] }]);
    await contact('1003', WEEK_1, [{ actions: [PROSPECT] }]);
    await contact('1004', WEEK_1);
    const system = salesSystem([
      { id: '1001', at: later(WEEK_1, 1) },
      { phone: '+15550100', at: later(WEEK_1, 1) },
    ]);
    // ManyChat itself, whose record holds a name the request must not carry.
    const manychat = new ManyChatHttpClient({
      apiToken: 'tok',
      fetchImpl: ((url: string) => {
        const id = new URL(url).searchParams.get('subscriber_id');
        const data = { id, name: 'Invented Person', whatsapp_phone: null, tags: [] };
        return Promise.resolve(
          Response.json({
            status: 'success',
            data: { ...data, phone: id === '1002' ? '+15550100' : null },
          }),
        );
      }) as unknown as typeof fetch,
    } as ConstructorParameters<typeof ManyChatHttpClient>[0]);
    const { total } = await report({ purchases: lookup(system, manychat) });

    expect(total.paid).toMatchObject({ count: 2, of: 3 });
    expect(system.headers.map(headers => headers.get('authorization'))).toEqual([
      `Bearer ${TOKEN}`,
      `Bearer ${TOKEN}`,
    ]);
    expect(system.requests[0]!.contacts.map(({ id }) => id).sort()).toEqual([
      '1001',
      '1002',
      '1003',
    ]);
    expect(system.requests[0]).toMatchObject({
      from: '2026-02-23T05:00:00.000Z',
      to: '2026-03-09T04:00:00.000Z',
    });
    expect(system.requests[0]!.contacts.every(entry => Object.keys(entry).length === 1)).toBe(true);
    expect(system.requests[1]!.contacts).toEqual([{ id: '1002', phone: '+15550100' }]);
    expect(JSON.stringify(system.requests)).not.toContain('Invented');
  });

  it('asks in batches of 500, and counts the totals once', async () => {
    const system = salesSystem([{ id: 'c0', at: later(WEEK_1, 1) }, { at: later(WEEK_1, 1) }]);
    const paces: number[] = [];
    const found = await purchaseLookup({
      url: URL_,
      token: TOKEN,
      phones: records(),
      fetchImpl: system.fetchImpl,
      pace: ms => Promise.resolve(void paces.push(ms)),
    })({
      from: WEEK_1,
      to: WEEK_2,
      subscriberIds: Array.from({ length: 501 }, (_unused, index) => `c${index}`),
    });
    expect(system.requests.map(({ contacts }) => contacts.length)).toEqual([500, 1]);
    expect(found.totals).toEqual({ purchases: 2, unlinked: 1 });
    // At most 60 requests a minute.
    expect(Math.min(...paces)).toBeGreaterThan(1_000);
  });

  it('still asks once with no prospect, and prints what was bought without the agent', async () => {
    await contact('1004', WEEK_1);
    const system = salesSystem([{ at: later(WEEK_1, 1) }, { id: '77', at: later(WEEK_1, 1) }]);
    const { unaccounted } = await report({ purchases: lookup(system) });
    expect(system.requests.map(({ contacts }) => contacts)).toEqual([[]]);
    expect(unaccounted).toEqual({ otherPurchases: 2, unlinked: 1 });
  });

  it('counts other purchases and unlinked, with a payment after the period in neither', async () => {
    await contact('payer', WEEK_2, [{ actions: [PROSPECT] }]);
    await contact('after-period', WEEK_2, [{ actions: [PROSPECT] }]);
    await contact('late', WEEK_1, [{ actions: [PROSPECT] }]);
    const system = salesSystem([
      { id: 'payer', at: later(WEEK_2, 1) },
      { id: 'payer', at: later(WEEK_2, 2) }, // a second one
      { id: 'after-period', at: later(WEEK_2, 7) }, // after 9 March, inside the window
      { id: 'late', at: later(WEEK_1, 20) }, // after both
      { id: 'stranger', at: later(WEEK_1, 1) },
      { at: later(WEEK_1, 1) },
    ]);
    const { total, unaccounted } = await report({ purchases: lookup(system) });
    expect(total.paid).toMatchObject({ count: 2, of: 3 });
    expect(unaccounted).toEqual({ otherPurchases: 3, unlinked: 1 });
  });

  it('counts one purchase once when two contacts share the number it was made with', async () => {
    await contact('one', WEEK_1, [{ actions: [PROSPECT] }]);
    await contact('other', WEEK_1, [{ actions: [PROSPECT] }]);
    const phones = records({ one: '+15550100', other: '+15550100' });
    const system = salesSystem([
      { phone: '+15550100', at: later(WEEK_1, 1) },
      { at: later(WEEK_1, 1) },
    ]);
    const { unaccounted } = await report({ purchases: lookup(system, phones) });
    expect(unaccounted).toEqual({ otherPurchases: 1, unlinked: 1 });
  });

  it('counts one found by id for a contact and by the same number for another once', async () => {
    await contact('linked', WEEK_1, [{ actions: [PROSPECT] }]);
    await contact('other', WEEK_1, [{ actions: [PROSPECT] }]);
    const system = salesSystem([{ id: 'linked', phone: '+15550100', at: later(WEEK_1, 1) }]);
    const purchases = lookup(system, records({ other: '+15550100' }));
    expect((await report({ purchases })).unaccounted.otherPurchases).toBe(0);
  });

  it('counts two buyers of one item at the same instant as two purchases', async () => {
    for (const id of ['by-id-1', 'by-id-2', 'by-phone-1', 'by-phone-2']) {
      await contact(id, WEEK_1, [{ actions: [PROSPECT] }]);
    }
    const phones = records({ 'by-phone-1': '+15550100', 'by-phone-2': '+15550101' });
    const [first, second] = [later(WEEK_1, 1), later(WEEK_1, 2)];
    const system = salesSystem([
      { id: 'by-id-1', at: first },
      { id: 'by-id-2', at: first },
      { phone: '+15550100', at: second },
      { phone: '+15550101', at: second },
      { at: later(WEEK_1, 3) },
    ]);
    const { total, unaccounted } = await report({ purchases: lookup(system, phones) });
    expect(total.paid).toMatchObject({ count: 4, of: 4 });
    expect(unaccounted).toEqual({ otherPurchases: 1, unlinked: 1 });
  });

  const uncounted = (value: string) => ({ paid: value, alreadyBought: value });

  it.each([
    ['a refusal', () => Promise.resolve(new Response('no', { status: 403 })), /status 403/],
    ['an invalid answer', () => Promise.resolve(Response.json({ purchases: [] })), /invalid/],
    ['text', () => Promise.resolve(new Response('<html>')), /invalid/],
    [
      'a contact nobody asked about',
      () =>
        Promise.resolve(
          Response.json({
            purchases: [{ contactId: 'zz', purchasedAt: WEEK_1.toISOString(), item: 'x' }],
            totals: { purchases: 1, unlinked: 0 },
          }),
        ),
      /invalid/,
    ],
    ['no connection', () => Promise.reject(new TypeError('fetch failed')), /reached/],
    [
      'a timeout',
      (init: RequestInit) =>
        new Promise<Response>((_unused, reject) => {
          init.signal!.addEventListener('abort', () => reject(init.signal!.reason as Error));
        }),
      /did not answer/,
    ],
  ])(
    '%s in the second batch leaves no line counted by halves',
    async (_unused, respond, reason) => {
      // The second request is the one by phone, so the first batch had answered.
      await contact('1001', WEEK_1, [{ actions: [PROSPECT, OFFERED], reason: 'complaint' }]);
      const system = salesSystem([], (call, init) => (call === 2 ? respond(init) : undefined));
      const purchases = lookup(system, records({ 1001: '+15550100' }), 50);
      const { total, unaccounted, paid } = await report({ purchases });
      expect(system.requests).toHaveLength(2);
      expect(total).toMatchObject({
        contacts: 1,
        handedOff: { count: 1, of: 1 },
        prospects: 'unavailable',
        priceGiven: 'unavailable',
        linkSent: 'unavailable',
        ...uncounted('unavailable'),
      });
      expect(unaccounted).toEqual({ otherPurchases: 'unavailable', unlinked: 'unavailable' });
      expect(paid).toMatchObject({ source: 'failed', reason: expect.stringMatching(reason) });
    },
  );

  it('fails as a whole when a phone number could not be read', async () => {
    await contact('1001', WEEK_1, [{ actions: [PROSPECT] }]);
    const broken = { ...records(), readPhone: () => Promise.reject(new Error('down')) };
    const { paid } = await report({ purchases: lookup(salesSystem(), broken) });
    expect(paid.source).toBe('failed');
  });

  it('with no source, counts every prospect write and measures no purchase', async () => {
    await contact('1001', WEEK_1, [{ actions: [PROSPECT, LINK] }]);
    const built = await report();
    expect(built.total).toMatchObject({
      prospects: { count: 1, of: 1 },
      linkSent: { count: 1, of: 1 },
      ...uncounted('not measured'),
    });
    expect(built.unaccounted).toEqual({
      otherPurchases: 'not measured',
      unlinked: 'not measured',
    });
    expect(formatReport(built).join('\n')).toMatch(/buyers could not be taken out of Prospects/);
  });

  const learning = { language: 'English', convertedTag: 'converted', maxRunCostUsd: 5 };
  const onTag = { ...tenant, rules: { ...tenant.rules, learning } };

  it('on the tag, counts every tagged prospect as paid', async () => {
    await contact('1001', WEEK_1, [{ actions: [PROSPECT] }]);
    await contact('1002', WEEK_1, [{ actions: [PROSPECT] }]);
    const contacts = records({}, { 1001: ['converted'] });
    const built = await report({ config: onTag, contacts });
    expect(built.total).toMatchObject({
      prospects: { count: 2, of: 2 },
      paid: { count: 1, of: 2 },
      alreadyBought: 'not measured',
    });
    expect(built.unaccounted.unlinked).toBe('not measured');
    expect(formatReport(built).join('\n')).toMatch(/Paid comes from the learning\.convertedTag/);
  });

  it('on the tag, a read that fails makes the lookup fail', async () => {
    await contact('1001', WEEK_1, [{ actions: [PROSPECT] }]);
    const contacts = { ...records(), readContact: () => Promise.reject(new Error('down')) };
    const { total } = await report({ config: onTag, contacts });
    expect(total).toMatchObject({ prospects: 'unavailable', paid: 'unavailable' });
  });
});

describe('the period before (specs/059 V7)', () => {
  it('gives a word to a rate both periods counted, and none otherwise', async () => {
    for (let index = 0; index < 24; index += 1) {
      const before = later(WEEK_1, -7);
      await contact(`b${index}`, before, [index < 20 ? { actions: [PROSPECT] } : {}]);
      await contact(`n${index}`, WEEK_1, [index < 4 ? { actions: [PROSPECT] } : {}]);
    }
    const printed = formatReport(await report({}, { compare: true })).join('\n');
    expect(printed).toMatch(/differ in adverts, prices and season/);
    expect(printed).toMatch(/Prospects +20 of 24 .* 4 of 24 .* difference shown$/m);
    expect(printed).toMatch(/Handed off +0 of 24 .* no difference shown$/m);
    expect(printed).toMatch(/Paid +not measured +not measured$/m);
  });
});

/* ----------------------------------------------------------- the learning job */

describe('the learning job labels by purchase (specs/059 V9)', () => {
  const learning = { language: 'English', maxRunCostUsd: 5 };
  const config = { ...tenant, rules: { ...tenant.rules, learning } };
  const job = (purchases: PurchaseLookup, analyst: Partial<Analyst> = {}) =>
    new LearningJob({
      db,
      tenantId: TENANT,
      config: () => config,
      contacts: { readContact: () => Promise.reject(new Error('no tag is read')) },
      purchases,
      analyst: analyst as Analyst,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      pace: noPace,
    });
  const seed = async () => {
    for (const id of ['bought', 'bought-before', 'not-yet']) {
      await contact(id, later(NOW, -30), [{ actions: [OFFERED] }]);
    }
  };

  it('converted for one after the first message, not_converted otherwise', async () => {
    await seed();
    const system = salesSystem([
      { id: 'bought', at: later(NOW, -5) },
      { id: 'bought-before', at: later(NOW, -40) },
    ]);
    const outcome = await job(lookup(system)).run(NOW);
    expect(outcome).toMatchObject({ status: 'insufficient', converted: 1, notConverted: 2 });
  });

  it('ends failed on an unread one, and labels nobody', async () => {
    await seed();
    const system = salesSystem([], () => Promise.resolve(new Response('', { status: 500 })));
    const outcome = await job(lookup(system)).run(NOW);
    expect(outcome.status).toBe('failed');
    const [row] = await db.select().from(learningRuns);
    expect(row).toMatchObject({ status: 'failed' });
    expect([row!.convertedCount, row!.notConvertedCount].some(count => (count ?? 0) > 0)).toBe(
      false,
    );
  });
});

/* -------------------------------------------------------------- the commands */

describe('agent metrics report (specs/059 V10, V11)', () => {
  let printed: string[];
  let dir: string;
  beforeEach(() => {
    printed = [];
    for (const method of ['log', 'error', 'warn'] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void printed.push(args.join(' ')));
    }
    dir = mkdtempSync(join(tmpdir(), 'agent-report-'));
    cpSync(FIXTURE, dir, { recursive: true });
    vi.stubEnv('CONFIG_DIR', dir);
    vi.stubEnv('AGENT_MODEL', 'mock:demo');
    vi.stubEnv('PUBLIC_BASE_URL', 'https://agent.example.com');
    vi.stubEnv('MANYCHAT_SHARED_SECRET', SECRET);
    vi.stubEnv('DATABASE_URL', 'pglite');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const withBlocks = (extra: object) => {
    const path = join(dir, 'rules.json');
    const rules = JSON.parse(readFileSync(path, 'utf8')) as object;
    writeFileSync(path, JSON.stringify({ ...rules, ...extra }));
  };
  const command = (args: string[], over: Partial<ReportDeps> = {}) =>
    runMetricsReport(args, (_unused, config) => Promise.resolve(depsOf({ config, ...over })), NOW);

  it('exits 1 without a metrics block, and 2 on an option it does not have', async () => {
    expect(await command([])).toBe(1);
    expect(printed.join('\n')).toMatch(/no "metrics" block/);
    expect(await command(['--weeks', 'x'])).toBe(2);
  });

  it('covers 8 full weeks by default', async () => {
    withBlocks({ metrics: METRICS });
    expect(await command([])).toBe(0);
    expect(printed.join('\n').match(/^Week of /gm)).toHaveLength(8);
    expect(printed.join('\n')).toContain('2026-01-12 to 2026-03-08 (America/New_York)');
  });

  it('says in its header when paid comes from the tag', async () => {
    const learning = { language: 'English', convertedTag: 'converted', maxRunCostUsd: 5 };
    withBlocks({ metrics: METRICS, learning });
    expect(await command([])).toBe(0);
    expect(printed.join('\n')).toMatch(/Paid comes from the learning\.convertedTag tag/);
  });

  it('exits 1 on a failed lookup, with the lines that need none printed', async () => {
    withBlocks({ metrics: METRICS });
    await contact('1001', WEEK_1, [{ actions: [PROSPECT] }]);
    const system = salesSystem([], () => Promise.resolve(new Response('', { status: 500 })));
    expect(await command([], { purchases: lookup(system) })).toBe(1);
    expect(printed.join('\n')).toMatch(/Contacts +1$/m);
    expect(printed.join('\n')).toMatch(/Paid +unavailable/);
    expect(printed.join('\n')).toMatch(/purchases unavailable: .*status 500/);
  });

  it.each([
    ['read', undefined],
    ['failed', () => Promise.resolve(new Response('+15550100 Invented Person', { status: 500 }))],
  ])(
    'prints no contact id, name, phone or message when the lookup %s',
    async (_unused, respond) => {
      withBlocks({ metrics: METRICS });
      await contact('990011', WEEK_1, [{ actions: [PROSPECT], reason: 'complaint' }]);
      await contact('990022', WEEK_1, [{ actions: [PROSPECT, LINK] }]);
      const system = salesSystem(
        [
          { id: '990011', at: later(WEEK_1, 1) },
          { phone: '+15550100', at: later(WEEK_1, 1) },
        ],
        respond,
      );
      const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(text => {
        printed.push(String(text));
        return true;
      });
      const purchases = lookup(system, records({ 990022: '+15550100' }));
      await command(['--by', 'setup', '--compare'], { purchases });
      stdout.mockRestore();
      expect(printed.length).toBeGreaterThan(0);
      expect(printed.join('\n')).not.toMatch(/990011|990022|5550100|Invented|Private/);
    },
  );
});

describe('agent eval --record (specs/059 V3)', () => {
  it('runs the suite three times, and compare refuses the mock model’s file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'agent-record-'));
    try {
      const suite = join(dir, 'suite');
      cpSync('evals/golden', suite, { recursive: true });
      const [first] = readFileSync(join(suite, 'cases.jsonl'), 'utf8').split('\n');
      writeFileSync(join(suite, 'cases.jsonl'), `${first}\n`);
      const file = join(dir, 'before.json');
      const agent = (...args: string[]) =>
        spawnSync(
          process.execPath,
          [
            '--experimental-strip-types',
            '--disable-warning=ExperimentalWarning',
            'src/cli.ts',
            ...args,
          ],
          {
            encoding: 'utf8',
            timeout: 120_000,
            env: {
              ...process.env,
              AGENT_MODEL: 'mock:demo',
              PUBLIC_BASE_URL: 'https://agent.example.com',
              MANYCHAT_SHARED_SECRET: SECRET,
              DATABASE_URL: 'pglite',
              CONFIG_DIR: FIXTURE,
              EVAL_DIR: suite,
              EVAL_JUDGE_MODEL: '',
            },
          },
        );
      const recorded = agent('eval', '--record', file);
      expect(recorded.stderr).toBe('');
      const value = JSON.parse(readFileSync(file, 'utf8')) as { runs: number; replies: unknown[] };
      expect([value.runs, value.replies.length]).toEqual([3, 3]);
      const compared = agent('eval', 'compare', file, file);
      expect([compared.status, compared.stderr]).toEqual([
        1,
        expect.stringContaining('mock model'),
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 240_000);
});
