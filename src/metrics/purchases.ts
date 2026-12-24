import { z } from 'zod';
import type { ContactReader, PhoneReader } from '../channels/manychat/client.ts';
import type { Env } from '../contracts/config.ts';

/** The most contacts one request may ask about (specs/059). */
export const MAX_CONTACTS_PER_REQUEST = 500;
/** How long the sales system has to answer one request, body included. */
export const PURCHASES_TIMEOUT_MS = 10_000;
/**
 * Between two requests to the sales system, and between two phone reads: under
 * one a second, so a run neither trips a per-minute limit nor takes ManyChat's
 * capacity from live turns, as the cohort's tag reads (specs/031).
 */
export const PURCHASES_INTERVAL_MS = 1_100;

const instant = z.iso.datetime({ offset: true }).transform(value => new Date(value));

/** What the tenant's sales system answers (C3). */
const PurchasesAnswer = z.object({
  purchases: z.array(
    z.object({
      contactId: z.string().min(1),
      purchasedAt: instant,
      // Printed to a terminal, so nothing that could steer one.
      item: z
        .string()
        .min(1)
        .max(200)
        .regex(/^\P{Cc}+$/u),
    }),
  ),
  totals: z
    .object({
      purchases: z.number().int().nonnegative(),
      unlinked: z.number().int().nonnegative(),
    })
    .refine(({ purchases, unlinked }) => unlinked <= purchases),
});

export interface Purchase {
  purchasedAt: Date;
  /** The tenant's own name for what was bought. Never interpreted. */
  item: string;
}

/**
 * The lookup failed as a whole, so nobody may be counted as not having bought.
 * The message says how, and carries no contact id, number or answer text (C5).
 */
export class PurchasesUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PurchasesUnavailable';
  }
}

export interface PurchasesQuestion {
  /** Included; what `totals` counts from. */
  from: Date;
  /** Not included. */
  to: Date;
  /** Each contact once. */
  subscriberIds: readonly string[];
  signal?: AbortSignal | undefined;
}

export interface PurchasesFound {
  /** Each contact with a purchase, whenever it was made. One absent has none. */
  byContact: ReadonlyMap<string, readonly Purchase[]>;
  /**
   * The number, in digits alone, of each contact whose purchase was found by it:
   * two contacts with one number are answered the same purchase. Never printed (C5).
   */
  phones: ReadonlyMap<string, string>;
  /** The period's purchases, whoever bought. */
  totals: { purchases: number; unlinked: number };
}

/** Asks which contacts bought and when. Rejects with `PurchasesUnavailable`. */
export type PurchaseLookup = (question: PurchasesQuestion) => Promise<PurchasesFound>;

export interface PurchaseLookupOptions {
  url: string;
  token: string;
  /** The channel's contact record, read only for the phone of a contact not found by id. */
  phones: PhoneReader;
  /** The sales system's HTTP boundary, faked by tests. */
  fetchImpl?: typeof fetch | undefined;
  pace?: ((ms: number) => Promise<void>) | undefined;
  timeoutMs?: number | undefined;
}

type AskedContact = { id: string; phone?: string };

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * The tenant's sales system over the contract of specs/059 § Purchases come
 * from the tenant: every contact by id, then those without a purchase once
 * more by phone. Names are never sent: two people share one.
 */
export function purchaseLookup(opts: PurchaseLookupOptions): PurchaseLookup {
  const { fetchImpl = fetch, pace = wait, timeoutMs = PURCHASES_TIMEOUT_MS } = opts;
  // Kept across questions: `--compare` asks two in a row.
  let asked = false;

  const request = async (
    { from, to, signal }: PurchasesQuestion,
    contacts: readonly AskedContact[],
  ) => {
    if (asked) await pace(PURCHASES_INTERVAL_MS);
    asked = true;
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(timeoutMs);
    let body: unknown;
    try {
      const response = await fetchImpl(opts.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${opts.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: from.toISOString(), to: to.toISOString(), contacts }),
        // A redirect would carry the contacts to an address nobody configured.
        redirect: 'error',
        signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new PurchasesUnavailable(`the sales system refused with status ${response.status}`);
      }
      body = await response.json();
    } catch (error) {
      if (error instanceof PurchasesUnavailable) throw error;
      if (signal?.aborted) throw new PurchasesUnavailable('the lookup was stopped');
      if (timeout.aborted) {
        throw new PurchasesUnavailable(`the sales system did not answer in ${timeoutMs / 1000} s`);
      }
      throw new PurchasesUnavailable(
        error instanceof SyntaxError
          ? 'the sales system gave an invalid answer'
          : 'the sales system could not be reached',
      );
    }
    const answer = PurchasesAnswer.safeParse(body);
    const ids = new Set(contacts.map(contact => contact.id));
    // A purchase of a contact nobody asked about means the ids do not line up,
    // and dropping it could turn a sale into a lost one.
    if (!answer.success || answer.data.purchases.some(({ contactId }) => !ids.has(contactId))) {
      throw new PurchasesUnavailable('the sales system gave an invalid answer');
    }
    return answer.data;
  };

  const phoneOf = async (subscriberId: string, signal: AbortSignal | undefined) => {
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      return await opts.phones.readPhone(
        subscriberId,
        signal ? AbortSignal.any([timeout, signal]) : timeout,
      );
    } catch {
      // Unread is not absent: the contact may have bought under their number.
      throw new PurchasesUnavailable("a contact's phone number could not be read from the channel");
    }
  };

  return async question => {
    const byContact = new Map<string, Purchase[]>();
    let totals: PurchasesFound['totals'] | undefined;
    const ask = async (contacts: readonly AskedContact[]) => {
      const answer = await request(question, contacts);
      // They cover the period, whoever was asked about, so the first will do.
      totals ??= answer.totals;
      for (const { contactId, purchasedAt, item } of answer.purchases) {
        const list = byContact.get(contactId) ?? [];
        list.push({ purchasedAt, item });
        byContact.set(contactId, list);
      }
    };

    // One request even with nobody to ask about: people buy without the agent.
    const { subscriberIds, signal } = question;
    for (const batch of batches(subscriberIds.map(id => ({ id })))) await ask(batch);

    const withPhone: Required<AskedContact>[] = [];
    const missing = subscriberIds.filter(id => !byContact.has(id));
    for (const [index, id] of missing.entries()) {
      if (index > 0) await pace(PURCHASES_INTERVAL_MS);
      const phone = await phoneOf(id, signal);
      if (phone !== null) withPhone.push({ id, phone });
    }
    if (withPhone.length > 0) for (const batch of batches(withPhone)) await ask(batch);

    const phones = new Map(
      withPhone
        .filter(({ id }) => byContact.has(id))
        .map(({ id, phone }) => [id, phone.replace(/\D/g, '')]),
    );
    return { byContact, phones, totals: totals! };
  };
}

/** In lists of at most `MAX_CONTACTS_PER_REQUEST`, and one empty list for none. */
function batches(contacts: readonly AskedContact[]): AskedContact[][] {
  const count = Math.max(1, Math.ceil(contacts.length / MAX_CONTACTS_PER_REQUEST));
  return Array.from({ length: count }, (_unused, index) =>
    contacts.slice(index * MAX_CONTACTS_PER_REQUEST, (index + 1) * MAX_CONTACTS_PER_REQUEST),
  );
}

/** The deployment's sales system, or undefined when `PURCHASES_URL` is unset. */
export function purchaseLookupFor(
  env: Pick<Env, 'PURCHASES_URL' | 'PURCHASES_TOKEN'>,
  phones: PhoneReader,
  fetchImpl?: typeof fetch,
): PurchaseLookup | undefined {
  if (env.PURCHASES_URL === undefined || env.PURCHASES_TOKEN === undefined) return undefined;
  return purchaseLookup({ url: env.PURCHASES_URL, token: env.PURCHASES_TOKEN, phones, fetchImpl });
}

/** The channel reads a report or a learning run makes. */
export type ContactRecords = ContactReader & PhoneReader;
