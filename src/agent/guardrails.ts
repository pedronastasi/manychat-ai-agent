import {
  AgentReply,
  AgentReplyForModel,
  EscalationReason,
  MAX_MESSAGE_CHARS,
  MAX_MESSAGES_PER_REPLY,
} from '../contracts/agent.ts';
import type { Catalog, Rules } from '../contracts/config.ts';
import { openedBy } from './payment-message.ts';
import type { PaymentMessage, PaymentSetup } from './payment-message.ts';
import { ACTION_NOTE_LINE, FENCE, FENCE_END, PROMPT_MARKERS } from './prompt.ts';

/**
 * What turned a reply into an escalation. Only `model` and `confidence` leave
 * output that passed every check, so only they let an `onEscalation` note be
 * written (specs/024 § A handoff summary survives the escalation it describes).
 */
export type EscalationCause = 'model' | 'confidence' | 'schema' | 'leak' | 'error';

export interface GuardedReply {
  reply: AgentReply;
  /** Adjustments applied after the model returned; surfaced in logs and evals. */
  interventions: string[];
  /** Set when `reply.escalate` is. */
  escalatedBy?: EscalationCause;
}

/**
 * Whitespace and emoji trailing the final character.
 *
 * Deliberately NOT `\p{Emoji_Component}`, which includes the ASCII digits: that
 * would strip a trailing price off the message before testing it.
 *
 * Written as an alternation rather than one character class: a class holding
 * ZWJ and the skin-tone modifiers can match half a grapheme, which is what
 * `no-misleading-character-class` exists to catch.
 */
const TRAILING_DECORATION = /(?:\s|\p{Extended_Pictographic}|️|‍|[\u{1F3FB}-\u{1F3FF}])+$/u;

/**
 * Full stops that do not finish a sentence: an abbreviation (`p.m.`, `p. m.`)
 * or an ellipsis typed as dots. The `…` character is not a full stop at all.
 */
const UNFINISHED_STOP = /(?:(?<!\p{L})\p{L}\.\s?\p{L}\.|\.{2,})$/u;

/**
 * Whether a message leaves the turn on a question, ignoring the emoji a chat
 * persona signs off with.
 *
 * A question mark that only emoji or spaces separate from a finished sentence
 * (`It starts on Friday. <emoji>?`) asks nothing, and counting it would drop
 * the turn's real closing question. An emoji inside a question changes nothing,
 * and neither does one after an abbreviation (`5 p.m. <emoji>?`) or an ellipsis,
 * which can trail off inside a question.
 *
 * Lives here rather than in the eval suite because the guardrails now decide
 * with it: a check the suite and the request path disagreed on would pass the
 * suite while a contact read something else.
 */
export function endsWithQuestion(message: string): boolean {
  const text = message.replace(TRAILING_DECORATION, '');
  if (!text.endsWith('?')) return false;
  const beforeMark = text.replace(/\?+$/, '');
  const sentence = beforeMark.replace(TRAILING_DECORATION, '');
  if (sentence === '') return false;
  // Nothing between the two: `at 5 p.m.?` is a question.
  if (sentence === beforeMark) return true;
  return !/[.!]$/.test(sentence) || UNFINISHED_STOP.test(sentence);
}

/**
 * The reply's own field names, built from the schema's keys, so a field added
 * later is covered without anyone remembering to extend a list here.
 */
const FIELD_NAMES = Object.keys(AgentReplyForModel.shape);

/**
 * Field names that are also ordinary words, so one alone on a line can be a
 * heading or a list item. Alone, they count as an echo only with a bare value
 * after them. A field missing from here gets the stricter treatment.
 */
const ORDINARY_WORDS: ReadonlySet<string> = new Set(['messages', 'notes', 'confidence']);

/** A field name at the start of a line, behind any quote, bullet or markdown. */
const FIELD_START = `^[\\s"'*_\`>#-]*(${FIELD_NAMES.join('|')})`;

/**
 * A line that writes one of the reply's own fields into the text:
 * `confidence: 0.9`, `"escalate": false`, `**closing_question:** ...`.
 */
const FIELD_ECHO = new RegExp(`${FIELD_START}["'*_\`]*\\s*[:=]`, 'i');

/** A line holding a field name and no value: `closing_question`, `**escalate:**`. */
const FIELD_NAME_ALONE = new RegExp(`${FIELD_START}[\\s"'*_\`:=]*$`, 'i');

/** A line holding only a value a reply field takes: `false`, `0.9`, `"complaint"`. */
const BARE_VALUE = new RegExp(
  `^[\\s"'*_\`>-]*(?:true|false|null|\\d+(?:\\.\\d+)?|${EscalationReason.options.join('|')})[\\s"'*_\`,]*$`,
  'i',
);

/**
 * The text's lines, each with whether it echoes a reply field, or copies the
 * note the server adds to earlier turns to say what it performed (specs/012).
 * History shows the model that note under its own replies, which invites it to
 * write one.
 *
 * Read over the whole text because a value on its own line is an echo only
 * after its field's name: a lone `false` or a number may be the answer.
 */
function markEchoes(text: string): { line: string; echo: boolean }[] {
  const lines = text.split('\n').map(line => ({
    line,
    echo: FIELD_ECHO.test(line) || ACTION_NOTE_LINE.test(line),
  }));
  lines.forEach((current, index) => {
    const name = FIELD_NAME_ALONE.exec(current.line)?.[1]?.toLowerCase();
    if (name === undefined) return;
    // Blank lines between the two are skipped: the value is no less stray.
    const next = lines.slice(index + 1).find(({ line }) => line.trim() !== '');
    const value = next !== undefined && BARE_VALUE.test(next.line) ? next : undefined;
    if (value !== undefined) value.echo = true;
    if (value !== undefined || !ORDINARY_WORDS.has(name)) current.echo = true;
  });
  return lines;
}

/**
 * Whether a message carries a line that echoes a reply field.
 *
 * Exported for the eval suite, which fails any reply that still carries one: a
 * suite with its own copy would pass while the request path let one through.
 */
export function hasFieldEcho(text: string): boolean {
  return markEchoes(text).some(({ echo }) => echo);
}

/**
 * The text without its field-echo lines, and without the gap they leave.
 *
 * Repeated until none is left, because removing a line can put a name directly
 * above a value: `messages`, `escalate: false`, `false`. Every pass removes at
 * least one line, so it ends.
 */
function stripFieldEchoes(text: string): string {
  let stripped = text;
  while (hasFieldEcho(stripped)) {
    stripped = markEchoes(stripped)
      .filter(({ echo }) => !echo)
      .map(({ line }) => line)
      .join('\n');
  }
  return stripped.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Text no reply to a contact contains in any language, and the model's working
 * notes do: the output format named, a bracketed aside to itself, or an aside
 * in brackets or parentheses about the reply's own emoji
 * (specs/001 § Working notes never reach the contact).
 */
const WORKING_NOTE_PATTERNS = [
  /\bJSON\b/,
  /\[\s*(?:correction|note|draft|thinking|reasoning|todo)\b/i,
  /[([][^()[\]]*\bemojis?\b/i,
];

/**
 * English words the model's notes use and other languages seldom do. Exactly
 * the list in specs/001 § English is a note where the tenant does not write it.
 */
const ENGLISH_NOTE_WORDS = new Set(
  (
    'and are better could from maybe must need needs not only should that the these this ' +
    'those wait was we were what when where which with would'
  ).split(' '),
);

/** Different words of the list that make one sentence a note (specs/001). */
const ENGLISH_NOTE_THRESHOLD = 3;

/** A link, without the punctuation that ends the sentence it is in. */
const LINK = /(?:https?:\/\/|www\.)\S*[^\s.!?,;:)\]]/gi;

/** What the English check needs to know of the tenant. */
export interface ReplyLanguage {
  /** `rules.json` `replyLanguages`. */
  replyLanguages: readonly string[];
  /** Names a reply may write in English whatever language it is in. */
  offeringNames: readonly string[];
}

/** Whether the tenant declares its languages, and English is not one. */
function neverWritesEnglish(replyLanguages: readonly string[]): boolean {
  return (
    replyLanguages.length > 0 && replyLanguages.every(tag => new Intl.Locale(tag).language !== 'en')
  );
}

/** Whether one sentence of the text is English, links and names aside. */
function hasEnglishSentence(text: string, offeringNames: readonly string[]): boolean {
  let prose = text.replace(LINK, ' ').toLowerCase();
  // Longest first: a name inside a longer one would leave the rest of it.
  for (const name of [...offeringNames].sort((one, other) => other.length - one.length)) {
    prose = prose.replaceAll(name.toLowerCase(), ' ');
  }
  return prose.split(/\n|(?<=[.!?])\s/).some(sentence => {
    const words = new Set(sentence.match(/\p{L}+/gu) ?? []);
    return [...words].filter(word => ENGLISH_NOTE_WORDS.has(word)).length >= ENGLISH_NOTE_THRESHOLD;
  });
}

/**
 * Whether a model reply carries its working notes in what the contact reads.
 * `notes` is never read: that field is where they belong. An output that is
 * not a reply is left to the schema check.
 */
export function carriesWorkingNotes(
  raw: unknown,
  markers: readonly string[] = [],
  { replyLanguages, offeringNames }: ReplyLanguage = { replyLanguages: [], offeringNames: [] },
): boolean {
  const parsed = AgentReply.safeParse(raw);
  if (!parsed.success) return false;
  const { messages, closing_question } = parsed.data;
  const lowered = markers.map(marker => marker.toLowerCase());
  const englishIsANote = neverWritesEnglish(replyLanguages);
  return [...messages, ...(closing_question === null ? [] : [closing_question])].some(
    text =>
      WORKING_NOTE_PATTERNS.some(pattern => pattern.test(text)) ||
      lowered.some(marker => text.toLowerCase().includes(marker)) ||
      (englishIsANote && hasEnglishSentence(text, offeringNames)),
  );
}

/**
 * Emoji anywhere in a message, with the joiners and modifiers that compose them.
 * Digits stay for the reason given on TRAILING_DECORATION.
 */
const EMOJI = /\p{Extended_Pictographic}|\u{FE0F}|\u{200D}|[\u{1F3FB}-\u{1F3FF}]/gu;

/**
 * A message as the repetition check compares it: lowercase, without emoji, with
 * whitespace collapsed and trimmed (specs/013 § A server-side guardrail catches
 * what the prompt misses).
 *
 * Collapsing whitespace also makes the separator irrelevant: an earlier reply
 * is stored as its messages joined by newlines, and the same reply split into
 * messages again must still compare equal.
 */
export function normalizeForRepetition(text: string): string {
  return text.toLowerCase().replace(EMOJI, '').replace(/\s+/g, ' ').trim();
}

/**
 * Whether a reply repeats an earlier one: any message on its own, or the whole
 * reply as delivered, equal to an earlier agent reply once normalized.
 *
 * Whole replies only, never lines within them. A reply that quotes a price the
 * last one also quoted is a different reply; matching on lines would replace
 * every answer that shares a sentence with its predecessor.
 */
function repeatsEarlierReply(
  body: readonly string[],
  delivered: readonly string[],
  earlier: readonly string[],
): boolean {
  const seen = new Set(earlier.map(normalizeForRepetition).filter(text => text.length > 0));
  if (seen.size === 0) return false;
  return [...body, delivered.join('\n')]
    .map(normalizeForRepetition)
    .some(text => text.length > 0 && seen.has(text));
}

/**
 * Deterministic escalation used whenever the model must not or cannot decide.
 *
 * The message is supplied by the caller from tenant configuration; this module
 * deliberately owns no customer-facing text (Constitution C9).
 */
export function escalationReply(reason: EscalationReason, message: string): AgentReply {
  return {
    messages: [message],
    escalate: true,
    escalation_reason: reason,
    confidence: 1,
    // A handoff has no next step to offer; the human takes the turn from here.
    closing_question: null,
  };
}

/**
 * Applies everything that must hold regardless of what the model produced
 * (Constitution C3). Model output is untrusted input: it is validated, clamped,
 * and checked for leakage before any of it can reach a customer.
 *
 * `earlierReplies` is the text of the agent's earlier turns in the
 * conversation, which the repetition check compares against (specs/013).
 *
 * `paymentLink` is the link the reply must carry because the turn sent a
 * silent payment-link flow (specs/023 § A silent payment flow leaves the link
 * to the reply).
 *
 * `payment` is the message the server built from the catalog: it takes the
 * place of everything the model wrote but its first message (specs/057).
 */
export function applyGuardrails(
  raw: unknown,
  rules: Rules,
  earlierReplies: readonly string[] = [],
  options: {
    paymentLink?: string | undefined;
    payment?: { built: PaymentMessage; setup: PaymentSetup } | undefined;
  } = {},
): GuardedReply {
  const interventions: string[] = [];

  const parsed = AgentReply.safeParse(raw);
  if (!parsed.success) {
    // A malformed reply is never repaired into a customer-facing answer — the
    // model failed to follow the contract, so a human takes the turn.
    return {
      reply: escalationReply('low_confidence', rules.messages.escalation),
      interventions: [
        `schema_invalid: ${parsed.error.issues.map(issue => issue.path.join('.')).join(',')}`,
      ],
      escalatedBy: 'schema',
    };
  }

  let reply = parsed.data;

  // Reply fields written into the text, such as a trailing "confidence: 0.9".
  // The fields are for the system, not the contact. Only the offending lines
  // go: the rest is a good answer, and handing off over one stray line would
  // cost the contact that answer (specs/001 § Reply fields never reach the
  // contact).
  const echoed =
    reply.messages.some(hasFieldEcho) ||
    (reply.closing_question !== null && hasFieldEcho(reply.closing_question));
  if (echoed) {
    interventions.push('field_echo_stripped');
    const messages = reply.messages
      .map(message => (hasFieldEcho(message) ? stripFieldEchoes(message) : message))
      .filter(message => message.length > 0);
    if (messages.length === 0) {
      return {
        reply: escalationReply('low_confidence', rules.messages.escalation),
        interventions,
        escalatedBy: 'leak',
      };
    }
    const closing =
      reply.closing_question !== null && hasFieldEcho(reply.closing_question)
        ? stripFieldEchoes(reply.closing_question) || null
        : reply.closing_question;
    reply = { ...reply, messages, closing_question: closing };
  }

  // Prompt/fence leakage: the model echoing its own scaffolding back.
  const leaked = reply.messages.some(
    message =>
      message.includes(FENCE) ||
      message.includes(FENCE_END) ||
      PROMPT_MARKERS.some(marker => message.includes(marker)),
  );
  if (leaked) {
    return {
      reply: escalationReply('low_confidence', rules.messages.escalation),
      interventions: ['prompt_leak_detected'],
      escalatedBy: 'leak',
    };
  }

  // Low confidence forces a handoff even when the model was happy to answer.
  let escalatedBy: EscalationCause | undefined = reply.escalate ? 'model' : undefined;
  if (!reply.escalate && reply.confidence < rules.confidenceThreshold) {
    interventions.push(`confidence_below_threshold: ${reply.confidence}`);
    reply = escalationReply('low_confidence', rules.messages.escalation);
    escalatedBy = 'confidence';
  }

  // Built once the model's own text has passed the checks for what a model
  // leaks: the template is the tenant's, checked at load, and a line of it that
  // looks like a reply field must not be cut out. Everything below applies to
  // it as to any reply (C3).
  const payment = reply.escalate ? undefined : options.payment;
  if (payment) {
    const [first, ...rest] = reply.messages;
    const { messages, opened } = openedBy(first, payment.built, payment.setup);
    const dropped = rest.length + (reply.closing_question === null ? 0 : 1) + (opened ? 0 : 1);
    // A count, never the text (C5).
    interventions.push(`payment_message_built: ${dropped} dropped`);
    reply = { ...reply, messages, closing_question: payment.built.question };
  }

  // Defensive clamps. The schema already bounds these, so reaching them means
  // something upstream changed; record it rather than failing the turn.
  if (reply.messages.length > MAX_MESSAGES_PER_REPLY) {
    reply = { ...reply, messages: reply.messages.slice(0, MAX_MESSAGES_PER_REPLY) };
    interventions.push('messages_truncated');
  }
  const overlong = reply.messages.some(message => message.length > MAX_MESSAGE_CHARS);
  if (overlong) {
    reply = {
      ...reply,
      messages: reply.messages.map(message => message.slice(0, MAX_MESSAGE_CHARS)),
    };
    interventions.push('message_truncated');
  }

  // Appended as its own message rather than joined onto the last one. That is
  // what makes the rule structural: a reply whose body ends on a bullet or a
  // URL still ends on a question, because the question is a separate message
  // and nothing can follow it.
  //
  // Skipped on an escalation, where the tenant's handoff copy is the whole
  // reply and a sales question after it would be absurd.
  //
  // Skipped when the body already ends on a question. The prompt tells the
  // model to leave the question to the field and it mostly complies, but when
  // it writes one into the body as well, appending a second asked the contact
  // the same thing twice in a row. Prose could not close that gap — this is the
  // same reason the question became a field in the first place.
  //
  // The body's own question wins because it is the one written in context. What
  // matters is that exactly one question ends the turn, not which.
  const bodyMessages = reply.messages;
  const body = bodyMessages.at(-1);
  let questionAppended = false;
  if (reply.closing_question !== null && !reply.escalate) {
    if (body !== undefined && endsWithQuestion(body)) {
      interventions.push('closing_question_already_in_body');
    } else {
      reply = { ...reply, messages: [...reply.messages, reply.closing_question] };
      questionAppended = true;
    }
  }

  // Verbatim repetition, most often an earlier answer replayed in reply to a
  // "thanks" (specs/013). Checked last, on what would be delivered: an earlier
  // reply is stored after its closing question was appended, so a replay only
  // compares equal once this one has its question too. The body's messages are
  // checked alone as well, so an earlier answer replayed under a new question
  // is still caught; the appended question is not, since a question asked once
  // before as a whole reply is not an answer repeated.
  //
  // Skipped on an escalation: the tenant's handoff copy is the same every time,
  // and a second handoff is not a repetition to close on. Skipped for the
  // payment message, which reads the same every time (specs/057): the closer in
  // its place would leave a contact who asks again with no way to pay.
  if (
    !reply.escalate &&
    !payment &&
    repeatsEarlierReply(bodyMessages, reply.messages, earlierReplies)
  ) {
    const closer = rules.messages.closer;
    if (closer === undefined) {
      // No closer configured: the repetition is recorded and goes out as it
      // is. Handing off instead would spend a person on a resolved conversation,
      // which is the outcome the spec rules out.
      interventions.push('duplicate_detected');
    } else {
      // The question was already answered; what is left is to close, so there
      // is nothing to ask and nothing to hand off.
      interventions.push('duplicate_replaced');
      reply = { ...reply, messages: [closer], closing_question: null };
      questionAppended = false;
    }
  }

  // A silent payment-link flow sent nothing, so a reply without the link
  // leaves the contact recorded at link_sent with no way to pay (specs/023
  // § A silent payment flow leaves the link to the reply). Checked last, on
  // what would be delivered. The link goes on its own line at the end of the
  // body, so the turn still ends on its one question. Skipped on an
  // escalation: the person taking over sends it. The payment message already
  // carries the links it should, and none beside a chosen method without one.
  const link = options.paymentLink;
  if (link !== undefined && !payment && !reply.escalate && !carriesLink(reply.messages, link)) {
    interventions.push('payment_link_added');
    reply = { ...reply, messages: withLink(reply.messages, link, questionAppended) };
  }

  return { reply, interventions, ...(escalatedBy ? { escalatedBy } : {}) };
}

/**
 * The messages with the link on its own line after the body's last one, or as
 * a message of its own ahead of a question the body ends on or that would not
 * fit beside it.
 */
function withLink(messages: readonly string[], link: string, questionAppended: boolean): string[] {
  const last = messages.length - 1;
  const asked = questionAppended || endsWithQuestion(messages[last] ?? '');
  const at = asked ? last - 1 : last;
  const target = messages[at];
  if (target === undefined || target.length + link.length + 1 > MAX_MESSAGE_CHARS) {
    return messages.toSpliced(at + 1, 0, link);
  }
  return messages.with(at, `${target}\n${link}`);
}

/**
 * Whether any message carries the link, as the catalog writes it or with its
 * percent-encoding undone, which is how a model often copies a URL with an
 * accented path. A trailing slash is optional.
 *
 * The link must end where the URL in the message ends: another offering's
 * link that starts with this one (`…/foundation-plus` for `…/foundation`) is
 * not this link, and counting it would leave the contact with the wrong one.
 */
export function carriesLink(messages: readonly string[], link: string): boolean {
  const bare = (url: string) => url.replace(/\/+$/, '');
  let decoded = link;
  try {
    decoded = decodeURI(link);
  } catch {
    // A malformed escape: only the link as written can match.
  }
  const patterns = [...new Set([bare(link), bare(decoded)])].map(
    form => new RegExp(`${escapeRegExp(form)}/?(?![\\p{L}\\p{N}_%/-])`, 'u'),
  );
  return messages.some(message => patterns.some(pattern => pattern.test(message)));
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Numbers with a currency cue nearby, e.g. "$45.000", "45000 pesos". */
const PRICE_PATTERN = /(?:\$\s?)([\d][\d.,]{2,})|([\d][\d.,]{2,})\s?(?:pesos|ars|usd)/gi;

/** Digits only, so "45.000", "45,000" and "45000" compare equal. */
const digits = (value: string) => value.replace(/[.,]/g, '');

/**
 * Flags prices that do not appear in the catalog.
 *
 * Used by the eval suite rather than the request path: the check is a heuristic
 * over numbers in text, and blocking live replies on a heuristic would trade a
 * rare invented price for frequent false escalations. In evals it is exactly the
 * right tool, because a human reads the failures.
 *
 * Grounding reads the catalog's prose as well as `price.amount`. A tenant whose
 * offering has tiers — a web-only discount, a deposit, a balance — documents
 * those figures in an FAQ answer or an offering's description, because `price`
 * holds one number per offering and cannot express them. Grounding against `price` alone
 * flagged every correct mention of such a figure, which is the failure mode that
 * gets the whole assertion switched off.
 */
export function findUngroundedPrices(messages: string[], catalog: Catalog): string[] {
  const allowed = new Set<string>();

  // What each payment method charges is a catalog price too (specs/057).
  const amounts = catalog.offerings.flatMap(({ price, paymentMethods = [] }) => [
    price.amount,
    ...paymentMethods.flatMap(({ total, parts = [] }) => [
      total.amount,
      ...parts.map(part => part.amount),
    ]),
  ]);
  for (const amount of amounts) {
    const major = amount / 100;
    allowed.add(digits(String(major)));
    allowed.add(digits(String(amount)));
    allowed.add(digits(major.toLocaleString('es-AR')));
    allowed.add(digits(major.toLocaleString('en-US')));
  }

  const prose = [
    ...catalog.offerings.map(offering => offering.description),
    ...catalog.faq.map(entry => entry.answer),
    // A deposit or an instalment the tenant published is a catalog price
    // (specs/023 § Verification item 6).
    ...catalog.paymentOptions.map(option => option.description),
  ].join(' ');
  for (const match of prose.matchAll(PRICE_PATTERN)) {
    allowed.add(digits((match[1] ?? match[2] ?? '').trim()));
  }

  const found: string[] = [];
  for (const message of messages) {
    for (const match of message.matchAll(PRICE_PATTERN)) {
      const value = (match[1] ?? match[2] ?? '').trim();
      if (!allowed.has(digits(value))) found.push(value);
    }
  }
  return found;
}
