import {
  ManyChat,
  ManyChatApiError,
  ManyChatConnectionError,
  ManyChatResponseError,
} from 'manychat-sdk';
import type { ContactTokenWriter } from '../../conversation/tokens.ts';
import type { PerformableAction } from '../../contracts/agent.ts';
import { ownReplyFlows, type Env } from '../../contracts/config.ts';
import { ContactRecord } from '../../contracts/manychat.ts';

// The worker retries on `ManyChatError.retryable` (specs/022 § Retries follow
// the SDK's retryable, not instanceof), and only this file imports the SDK.
export {
  ManyChatError,
  ManyChatApiError,
  ManyChatConnectionError,
  ManyChatResponseError,
} from 'manychat-sdk';

/**
 * What may be logged about a failed write, which the outbox retries. Never its
 * message: ManyChat's answer could quote the token it was sent (specs/022 §
 * Error text stays within what C5 and 019 allow).
 */
export function describeWriteError(error: unknown) {
  if (!(error instanceof Error)) return { name: typeof error };
  return {
    name: error.name,
    ...(error instanceof ManyChatApiError ? { status: error.status } : {}),
    ...(error instanceof ManyChatConnectionError ? { reason: error.reason } : {}),
    ...(error instanceof ManyChatResponseError ? { endpoint: error.endpoint } : {}),
  };
}

/**
 * Performs an action the agent staged on a turn (specs/012), one request per
 * action through the same rate limiter as delivery. Called only after the
 * reply's text has gone out.
 */
export interface ActionPerformer {
  performAction(subscriberId: string, action: PerformableAction): Promise<void>;
}

/**
 * Reads the turn's own contact for `get_contact` (specs/024). Returns tag names
 * and custom field values only: the subscriber's identifiers stop here.
 */
export interface ContactReader {
  readContact(subscriberId: string, signal: AbortSignal): Promise<ContactRecord>;
}

/**
 * Reads the contact's phone number, for the one caller that may pass it on: the
 * purchase lookup, which asks the tenant's own sales system about a contact it
 * did not know by id (specs/059, ADR-0031). Never for a turn or a log (C5).
 */
export interface PhoneReader {
  /** Null when the contact's record has none, or ManyChat no longer has the record. */
  readPhone(subscriberId: string, signal: AbortSignal): Promise<string | null>;
}

/**
 * ManyChat delivery client — the deferred path (ADR-0001).
 *
 * Delivery is two calls, not one: the reply text is written to a per-subscriber
 * custom field and a flow is then triggered to render it. `sendContent` cannot
 * be used, because Meta permits free-form messages only within 24h of the
 * contact's last message and ManyChat no longer accepts the `message_tag` that
 * used to lift that (specs/002-channel-contract.md).
 *
 * Only used when the model loses the race, so throughput is low; the limiter
 * exists to stay well under ManyChat's documented ~25 rps rather than to push
 * against it. Note each message now costs two requests.
 */
export interface ManyChatClient extends ContactTokenWriter, ActionPerformer {
  /**
   * Delivers a reply through `channel`'s reply flow, the default flow when it
   * has none of its own (specs/048).
   */
  sendText(subscriberId: string, messages: string[], channel?: string): Promise<void>;
}

/**
 * Every option the agent relies on is set here rather than inherited from the
 * SDK, because a dependency's default is not where delivery decisions get made
 * (specs/022 § Swapping the client for the SDK with its defaults would change
 * delivery).
 *
 * Ten a second, in bursts of five, stays well under ManyChat's documented ~25.
 * Chosen, not measured: change it when a measurement shows a need, and record
 * its date in specs/022.
 */
const RATE_LIMIT = { requestsPerSecond: 10, burst: 5 };

/**
 * Every call, the rate limiter's wait included, is abandoned after this and
 * fails as retryable (specs/022 § Every call is abandoned after 10 seconds).
 * Well inside the outbox's retry delay for a token write, so a hung write
 * cannot land after the worker has replaced the token it carries (specs/019).
 */
const TIMEOUT_MS = 10_000;

const pause = (ms: number) =>
  ms > 0 ? new Promise<void>(resolve => setTimeout(resolve, ms)) : Promise.resolve();

export interface ManyChatClientOptions {
  apiToken: string;
  baseUrl: string;
  /** Custom field the reply text is written to before the flow renders it. */
  replyField: string;
  /** Namespace of the flow that renders `replyField`. */
  replyFlowNs: string;
  /** The channels whose reply flow is their own, by channel (specs/048). */
  replyFlows?: Readonly<Record<string, string>>;
  /** Custom field that holds the contact's token (specs/019). */
  tokenField: string;
  /**
   * How long a contact's next reply message waits after the last one's flow
   * was triggered (specs/002 § Messages to one contact are paced). 0 sends
   * them back to back.
   */
  replyGapMs?: number;
  /** The ManyChat HTTP boundary, faked by tests (specs/004). */
  fetchImpl?: typeof fetch;
}

/**
 * The only file that imports `manychat-sdk` (specs/022 § The SDK sits behind
 * the ManyChatClient port). Build one per process and share it: the rate limit
 * belongs to the SDK instance, so two of them send at twice the rate.
 */
export class ManyChatHttpClient implements ManyChatClient, ContactReader, PhoneReader {
  private readonly api: ManyChat;
  private readonly replyField: string;
  private readonly replyFlowNs: string;
  private readonly replyFlows: Readonly<Record<string, string>>;
  private readonly tokenField: string;
  private readonly replyGapMs: number;
  /**
   * Each contact's sends, chained so that one starts only after the previous
   * one and its gap have ended. An entry lives only while a send or its gap is
   * pending.
   */
  private readonly lanes = new Map<string, Promise<void>>();

  constructor(opts: ManyChatClientOptions) {
    this.api = new ManyChat({
      apiToken: opts.apiToken,
      baseUrl: opts.baseUrl,
      timeoutMs: TIMEOUT_MS,
      rateLimit: RATE_LIMIT,
      ...(opts.fetchImpl ? { fetch: opts.fetchImpl } : {}),
    });
    this.replyField = opts.replyField;
    this.replyFlowNs = opts.replyFlowNs;
    this.replyFlows = opts.replyFlows ?? {};
    this.tokenField = opts.tokenField;
    this.replyGapMs = opts.replyGapMs ?? 0;
  }

  /**
   * Writes the reply, then triggers the flow that renders it
   * (specs/002-channel-contract.md § Deferred delivery goes through a flow).
   *
   * `subscriber.setCustomFieldByName` is per-subscriber. The SDK's
   * `page.setBotField` takes near-identical parameters and writes a value every
   * contact sees, so the only thing distinguishing a safe write from one that
   * leaks a contact's reply to a different contact is this method name — hence
   * the two are never abstracted behind one helper (specs/022).
   */
  private async sendOne(subscriberId: string, text: string, flowNs: string): Promise<void> {
    await this.api.subscriber.setCustomFieldByName({
      subscriber_id: subscriberId,
      field_name: this.replyField,
      field_value: text,
    });
    await this.api.sending.sendFlow({ subscriber_id: subscriberId, flow_ns: flowNs });
  }

  /**
   * Writes the contact's token to their own custom field, the same
   * per-subscriber endpoint as a reply, so ManyChat can send it back
   * (specs/019 § Each contact's token lives in ManyChat, never in a response).
   */
  async writeToken(subscriberId: string, token: string): Promise<void> {
    await this.api.subscriber.setCustomFieldByName({
      subscriber_id: subscriberId,
      field_name: this.tokenField,
      field_value: token,
    });
  }

  /**
   * Every endpoint here is per-subscriber and takes the turn's own contact, so
   * an action cannot land on anyone else (specs/012 § The subscriber is never
   * a parameter).
   */
  async performAction(subscriberId: string, action: PerformableAction): Promise<void> {
    const subscriber = { subscriber_id: subscriberId };
    switch (action.tool) {
      case 'send_flow':
        return this.api.sending.sendFlow({ ...subscriber, flow_ns: action.flowNs });
      // A tracking flow is a flow like any other; only the server sends it
      // (specs/027 § A tracking flow sends no message).
      case 'send_event':
        return this.api.sending.sendFlow({ ...subscriber, flow_ns: action.flowNs });
      case 'add_tag':
        return this.api.subscriber.addTagByName({ ...subscriber, tag_name: action.tag });
      case 'remove_tag':
        return this.api.subscriber.removeTagByName({ ...subscriber, tag_name: action.tag });
      case 'set_field':
        return this.api.subscriber.setCustomFieldByName({
          ...subscriber,
          field_name: action.field,
          field_value: action.value,
        });
      // A note is a field write like any other; only its value is free text
      // (specs/024 § Three free-text notes, declared and bounded).
      case 'write_note':
        return this.api.subscriber.setCustomFieldByName({
          ...subscriber,
          field_name: action.field,
          field_value: action.text,
        });
      case 'schedule_nudge':
        // A row in `nudges`, written by NudgingPerformer (specs/025). Reaching
        // ManyChat with one means the wrapper was left out.
        throw new Error('schedule_nudge is not a ManyChat action');
      case 'plugin':
        // Performed by its plugin (specs/036); the same mistake as above.
        throw new Error('a plugin tool is not a ManyChat action');
    }
  }

  /**
   * `getInfo` for the turn's own contact, through the same rate limiter as
   * every other call. Parsed down to tags and fields before it is returned
   * (C3), so no turn holds the contact's name or number.
   */
  async readContact(subscriberId: string, signal: AbortSignal): Promise<ContactRecord> {
    const subscriber = await this.api.subscriber.getInfo(
      { subscriber_id: subscriberId },
      { signal },
    );
    return ContactRecord.parse(subscriber);
  }

  /**
   * The number the contact writes from, or else the one ManyChat was given. A
   * contact deleted there has no record to read a number from; any other
   * failure is thrown, since an unread number is not an absent one (specs/059).
   */
  async readPhone(subscriberId: string, signal: AbortSignal): Promise<string | null> {
    try {
      const { whatsapp_phone: whatsapp, phone } = await this.api.subscriber.getInfo(
        { subscriber_id: subscriberId },
        { signal },
      );
      return whatsapp?.trim() || phone?.trim() || null;
    } catch (error) {
      if (error instanceof ManyChatApiError && (error.status === 400 || error.status === 404)) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Sends one reply, after any earlier send to the same contact and its gap
   * (specs/002 § Messages to one contact are paced). The returned promise
   * settles with this reply's own delivery; the gap after it holds back only
   * the contact's next send, never the caller.
   */
  sendText(subscriberId: string, messages: string[], channel?: string): Promise<void> {
    // A flow is authored per channel, so the reply goes out through the one
    // for the channel the contact wrote on (specs/048). The lane is the
    // contact's on every channel: the reply field is theirs, not a channel's.
    const flowNs =
      (channel !== undefined && Object.hasOwn(this.replyFlows, channel)
        ? this.replyFlows[channel]
        : undefined) ?? this.replyFlowNs;
    const before = this.lanes.get(subscriberId) ?? Promise.resolve();
    const sending = before.then(() => this.sendEach(subscriberId, messages, flowNs));
    const lane = sending.then(
      () => pause(this.replyGapMs),
      () => pause(this.replyGapMs),
    );
    this.lanes.set(subscriberId, lane);
    void lane.then(() => {
      if (this.lanes.get(subscriberId) === lane) this.lanes.delete(subscriberId);
    });
    return sending;
  }

  private async sendEach(subscriberId: string, messages: string[], flowNs: string): Promise<void> {
    // Sequential, so the contact receives them in the order they were written,
    // and so each flow renders its own message rather than the last one written.
    // The gap gives a flow time to render the field before the next message
    // overwrites it, and spaces the messages as a person typing them would.
    //
    // The field is written immediately before each trigger and never assumed to
    // have survived: a retry re-runs both calls, because a field left over from
    // a half-finished attempt may since have been overwritten by another turn.
    for (const [index, text] of messages.entries()) {
      if (index > 0) await pause(this.replyGapMs);
      await this.sendOne(subscriberId, text, flowNs);
    }
  }
}

/**
 * The one client a process shares between the server and the outbox worker
 * (specs/022 § One instance per process).
 *
 * Without an API token no SDK instance is built, since the SDK refuses an empty
 * key and the server must still boot for local development. The deferred path
 * then cannot deliver, so each call fails loudly rather than silently dropping
 * a contact's reply.
 */
export function manychatClientFor(
  env: Env,
  fetchImpl?: typeof fetch,
): ManyChatClient & ContactReader & PhoneReader {
  if (!env.MANYCHAT_API_TOKEN) {
    return {
      sendText: () =>
        Promise.reject(new Error('MANYCHAT_API_TOKEN is not set; cannot deliver deferred replies')),
      writeToken: () =>
        Promise.reject(new Error('MANYCHAT_API_TOKEN is not set; cannot write contact tokens')),
      performAction: () =>
        Promise.reject(new Error('MANYCHAT_API_TOKEN is not set; cannot perform actions')),
      readContact: () =>
        Promise.reject(new Error('MANYCHAT_API_TOKEN is not set; cannot read contacts')),
      readPhone: () =>
        Promise.reject(new Error('MANYCHAT_API_TOKEN is not set; cannot read contacts')),
    };
  }
  return new ManyChatHttpClient({
    apiToken: env.MANYCHAT_API_TOKEN,
    baseUrl: env.MANYCHAT_API_BASE,
    replyField: env.MANYCHAT_REPLY_FIELD,
    replyFlowNs: env.MANYCHAT_REPLY_FLOW_NS ?? '',
    replyFlows: ownReplyFlows(env),
    tokenField: env.MANYCHAT_TOKEN_FIELD,
    replyGapMs: env.MANYCHAT_REPLY_GAP_MS,
    ...(fetchImpl ? { fetchImpl } : {}),
  });
}
