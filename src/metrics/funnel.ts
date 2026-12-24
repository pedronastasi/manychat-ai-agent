import { and, asc, eq, gte, lt, min, sql } from 'drizzle-orm';
import { funnelField, intentField, paymentLinkFlow } from '../agent/tools.ts';
import type { ActionRecord, TurnOutcome } from '../contracts/agent.ts';
import { PROSPECT } from '../contracts/config.ts';
import type { Tools } from '../contracts/config.ts';
import type { Database } from '../db/client.ts';
import { conversations, turns } from '../db/schema.ts';
import { offeredOn } from '../learning/cohort.ts';
import type { Purchase, PurchasesFound } from './purchases.ts';
import type { Rate } from './stats.ts';

const DAY_MS = 86_400_000;

/** What turns from before specs/059 are reported under. */
export const UNRECORDED = 'unrecorded';
/** The group of a contact who wrote and was sent no agent turn. */
export const NO_AGENT_TURN = 'no agent turn';

/** What the report knows of one contact. Their ids and nothing they wrote (C5). */
export interface ContactFacts {
  subscriberId: string;
  firstMessageAt: Date;
  /** Their first performed intent write of `prospect` (specs/034). */
  prospectAt: Date | null;
  /** The funnel reached `offered` or later (specs/023). */
  offered: boolean;
  /** The payment-link flow was performed, the server's own from the reply included (specs/056). */
  linkSent: boolean;
  handoffReasons: ReadonlySet<string>;
  costUsd: number;
  /** Of each model turn. */
  latenciesMs: readonly number[];
  /** The setup of the turn that made them a prospect, or else of the first turn they got. */
  setup: string;
  /** Later sent a turn under another setup. */
  otherSetup: boolean;
}

/** Outcomes of a handoff before turns recorded why (specs/059). */
const ESCALATED: ReadonlySet<string> = new Set<TurnOutcome>([
  'escalated_precheck',
  'escalated_model',
  'failed_validation',
  'error',
]);
/** Agent turns the contact was never sent (specs/025, specs/046). */
const UNSENT: ReadonlySet<string> = new Set<TurnOutcome>(['nudge_skipped', 'superseded']);

/** The contacts whose first message is in the period, with all that followed it. */
export async function contactsOf(
  db: Database,
  tenantId: string,
  tools: Tools,
  { from, to }: { from: Date; to: Date },
): Promise<ContactFacts[]> {
  const firstMessage = min(turns.createdAt);
  const firsts = db
    .select({
      conversationId: turns.conversationId,
      subscriberId: conversations.subscriberId,
      at: sql<Date>`${firstMessage}`.mapWith(turns.createdAt).as('first_message_at'),
    })
    .from(turns)
    .innerJoin(conversations, eq(conversations.id, turns.conversationId))
    .where(and(eq(conversations.tenantId, tenantId), eq(turns.role, 'user')))
    .groupBy(turns.conversationId, conversations.subscriberId)
    // The column as encoder: postgres-js would send a bare Date as Date.toString().
    .having(
      and(
        gte(firstMessage, sql.param(from, turns.createdAt)),
        lt(firstMessage, sql.param(to, turns.createdAt)),
      ),
    )
    .as('firsts');

  const contacts = await db.select().from(firsts);
  const answers = await db
    .select({
      conversationId: turns.conversationId,
      createdAt: turns.createdAt,
      outcome: turns.outcome,
      model: turns.model,
      actions: turns.actions,
      costUsd: turns.costUsd,
      latencyMs: turns.latencyMs,
      setupId: turns.setupId,
      escalationReason: turns.escalationReason,
    })
    .from(turns)
    .innerJoin(firsts, eq(firsts.conversationId, turns.conversationId))
    .where(eq(turns.role, 'agent'))
    .orderBy(asc(turns.seq));

  const byConversation = Map.groupBy(answers, answer => answer.conversationId);
  return contacts.map(contact => ({
    subscriberId: contact.subscriberId,
    firstMessageAt: contact.at,
    ...factsOf(byConversation.get(contact.conversationId) ?? [], tools),
  }));
}

interface AgentTurn {
  createdAt: Date;
  outcome: string | null;
  model: string | null;
  actions: ActionRecord[] | null;
  costUsd: string | null;
  latencyMs: number | null;
  setupId: string | null;
  escalationReason: string | null;
}

/** What a contact's agent turns, oldest first, say of them. */
function factsOf(
  agentTurns: readonly AgentTurn[],
  tools: Tools,
): Omit<ContactFacts, 'subscriberId' | 'firstMessageAt'> {
  const intent = intentField(tools);
  const funnel = funnelField(tools);
  const link = paymentLinkFlow(tools);
  const performed = (turn: AgentTurn, match: (action: ActionRecord) => boolean) =>
    (turn.actions ?? []).some(action => action.status === 'performed' && match(action));

  const prospectTurn = agentTurns.findIndex(turn =>
    performed(
      turn,
      action =>
        action.tool === 'set_field' && action.id === intent?.id && action.value === PROSPECT,
    ),
  );
  const setupTurn =
    prospectTurn >= 0
      ? prospectTurn
      : agentTurns.findIndex(turn => !UNSENT.has(turn.outcome ?? ''));
  const setupOfTurn = (turn: AgentTurn) => turn.setupId ?? UNRECORDED;
  const setup = agentTurns[setupTurn] ? setupOfTurn(agentTurns[setupTurn]) : NO_AGENT_TURN;

  return {
    prospectAt: agentTurns[prospectTurn]?.createdAt ?? null,
    offered: funnel !== undefined && agentTurns.some(turn => offeredOn(turn.actions, funnel.id)),
    linkSent: agentTurns.some(turn =>
      performed(turn, action => action.tool === 'send_flow' && action.id === link?.id),
    ),
    handoffReasons: new Set(
      agentTurns.flatMap(turn => {
        if (turn.escalationReason !== null) return [turn.escalationReason];
        const before = turn.setupId === null && ESCALATED.has(turn.outcome ?? '');
        return before ? [UNRECORDED] : [];
      }),
    ),
    costUsd: agentTurns.reduce((total, turn) => total + Number(turn.costUsd ?? 0), 0),
    latenciesMs: agentTurns.flatMap(turn =>
      turn.model !== null && turn.latencyMs !== null ? [turn.latencyMs] : [],
    ),
    setup,
    otherSetup:
      setupTurn >= 0 &&
      agentTurns
        .slice(setupTurn + 1)
        .some(turn => !UNSENT.has(turn.outcome ?? '') && setupOfTurn(turn) !== setup),
  };
}

/** Who bought, from the deployment's one source (specs/059, ADR-0031). */
export type Paid =
  | { source: 'sales_system'; found: PurchasesFound }
  /** A tag has no date: a tagged prospect paid, and nothing says when. */
  | { source: 'tag'; tagged: ReadonlySet<string> }
  | { source: 'none' }
  /** A source is configured and could not be read. `reason` holds nothing of a contact. */
  | { source: 'failed'; reason: string };

/** A line that cannot be counted says why, and never reads as 0. */
export type Uncounted = 'unavailable' | 'not measured';
export type Line<T> = T | Uncounted;

export interface Breakdown extends Rate {
  /** Contacts under each reason or item; one contact can be under several. */
  by: ReadonlyMap<string, number>;
}

/** One row of the report: a week's contacts, a setup's, or all of them. */
export interface FunnelRow {
  contacts: number;
  prospects: Line<Rate>;
  priceGiven: Line<Rate>;
  linkSent: Line<Rate>;
  paid: Line<Breakdown>;
  alreadyBought: Line<number>;
  handedOff: Breakdown;
  costPerContactUsd: number | null;
  latenciesMs: readonly number[];
  /** A prospect's window has not closed, so `paid` can still rise. */
  open: boolean;
  /** Contacts later answered under another setup than the one they are counted under. */
  otherSetup: number;
}

export interface FunnelRules {
  paidWithinDays: number;
  /** Whether `tools.json` has a payment-link flow to count. */
  hasPaymentLink: boolean;
}

const earliest = (purchases: readonly Purchase[]): number =>
  Math.min(...purchases.map(({ purchasedAt }) => purchasedAt.getTime()));

function tally(lists: Iterable<Iterable<string>>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const list of lists) {
    for (const name of new Set(list)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

/**
 * The purchases that make a prospect `Paid`: their first, and what was bought
 * with it, when it came no later than `paidWithinDays` after the prospect
 * write. Undefined for a contact who did not pay in time.
 */
function payingPurchases(
  contact: ContactFacts,
  found: PurchasesFound,
  paidWithinDays: number,
): Purchase[] | undefined {
  const purchases = found.byContact.get(contact.subscriberId) ?? [];
  if (contact.prospectAt === null || purchases.length === 0) return undefined;
  const first = earliest(purchases);
  const closes = contact.prospectAt.getTime() + paidWithinDays * DAY_MS;
  if (first < contact.firstMessageAt.getTime() || first > closes) return undefined;
  return purchases.filter(({ purchasedAt }) => purchasedAt.getTime() === first);
}

/** Whether the contact's first purchase came before their first message. */
function boughtBefore(contact: ContactFacts, found: PurchasesFound): boolean {
  const purchases = found.byContact.get(contact.subscriberId) ?? [];
  return purchases.length > 0 && earliest(purchases) < contact.firstMessageAt.getTime();
}

/** Counts a row's lines over its contacts (specs/059 § The report follows contacts). */
export function funnelRow(
  contacts: readonly ContactFacts[],
  paid: Paid,
  rules: FunnelRules,
  now: Date,
): FunnelRow {
  const written = contacts.filter(contact => contact.prospectAt !== null);
  const found = paid.source === 'sales_system' ? paid.found : undefined;
  const buyers = found ? written.filter(contact => boughtBefore(contact, found)) : [];
  const prospects = written.filter(contact => !buyers.includes(contact));

  const ofProspects = (match: (contact: ContactFacts) => boolean): Line<Rate> =>
    paid.source === 'failed'
      ? 'unavailable'
      : { count: prospects.filter(match).length, of: prospects.length };

  const paidLine = (): Line<Breakdown> => {
    if (paid.source === 'failed') return 'unavailable';
    if (paid.source === 'none') return 'not measured';
    if (paid.source === 'tag') {
      const tagged = prospects.filter(contact => paid.tagged.has(contact.subscriberId));
      return { count: tagged.length, of: prospects.length, by: new Map() };
    }
    const paying = prospects.flatMap(contact => {
      const purchases = payingPurchases(contact, paid.found, rules.paidWithinDays);
      return purchases ? [purchases.map(({ item }) => item)] : [];
    });
    return { count: paying.length, of: prospects.length, by: tally(paying) };
  };

  const handedOff = contacts.filter(contact => contact.handoffReasons.size > 0);
  const cost = contacts.reduce((total, contact) => total + contact.costUsd, 0);
  return {
    contacts: contacts.length,
    prospects:
      paid.source === 'failed' ? 'unavailable' : { count: prospects.length, of: contacts.length },
    priceGiven: ofProspects(contact => contact.offered),
    linkSent: rules.hasPaymentLink ? ofProspects(contact => contact.linkSent) : 'not measured',
    paid: paidLine(),
    alreadyBought: found
      ? buyers.length
      : paid.source === 'failed'
        ? 'unavailable'
        : 'not measured',
    handedOff: {
      count: handedOff.length,
      of: contacts.length,
      by: tally(handedOff.map(contact => contact.handoffReasons)),
    },
    costPerContactUsd: contacts.length === 0 ? null : cost / contacts.length,
    latenciesMs: contacts.flatMap(contact => contact.latenciesMs),
    open: prospects.some(
      contact => contact.prospectAt!.getTime() + rules.paidWithinDays * DAY_MS >= now.getTime(),
    ),
    otherSetup: contacts.filter(contact => contact.otherSetup).length,
  };
}

/** The period's purchases that no `Paid` contact accounts for. */
export interface Unaccounted {
  /** Made before writing, after the window, a second one, or by nobody the agent knows. */
  otherPurchases: Line<number>;
  /** Those the tenant's system cannot link to any contact. */
  unlinked: Line<number>;
}

export function unaccounted(
  contacts: readonly ContactFacts[],
  paid: Paid,
  { paidWithinDays }: FunnelRules,
  { from, to }: { from: Date; to: Date },
): Unaccounted {
  if (paid.source === 'failed') return { otherPurchases: 'unavailable', unlinked: 'unavailable' };
  if (paid.source !== 'sales_system') {
    return { otherPurchases: 'not measured', unlinked: 'not measured' };
  }
  const { found } = paid;
  // The paying purchases made in the period, by instant and item, and then by
  // who the sales system found them for: a contact id, or a phone number.
  const byPurchase = new Map<string, { ids: number; phones: Map<string, number> }>();
  for (const contact of contacts) {
    const phone = found.phones.get(contact.subscriberId);
    const own = (payingPurchases(contact, found, paidWithinDays) ?? []).filter(
      ({ purchasedAt }) => purchasedAt >= from && purchasedAt < to,
    );
    const alike = Map.groupBy(own, ({ purchasedAt, item }) => `${purchasedAt.getTime()} ${item}`);
    for (const [key, { length }] of alike) {
      const buyers = byPurchase.get(key) ?? { ids: 0, phones: new Map<string, number>() };
      if (phone === undefined) buyers.ids += length;
      // Two contacts with one number were answered the same purchase.
      else buyers.phones.set(phone, Math.max(length, buyers.phones.get(phone) ?? 0));
      byPurchase.set(key, buyers);
    }
  }
  // One found by id for a contact and by phone for another, at the same instant
  // and for the same item, is taken as one: nobody bought it under two ids.
  const paying = [...byPurchase.values()].reduce((total, { ids, phones }) => {
    const byPhone = [...phones.values()].reduce((sum, count) => sum + count, 0);
    return total + Math.max(ids, byPhone);
  }, 0);
  return {
    otherPurchases: Math.max(0, found.totals.purchases - paying),
    unlinked: found.totals.unlinked,
  };
}
