import { MAX_MESSAGE_CHARS } from '../contracts/agent.ts';
import type { Catalog, Offering, PaymentMessageTemplate } from '../contracts/config.ts';
import { fillMethod, fillText, writeAmount } from '../contracts/config.ts';

/**
 * The message that asks for money, built from the catalog and the tenant's
 * template (specs/057). Pure: whether a turn gets one is `ToolTurn`'s to say.
 */

/** What a tenant with a `paymentMessage` needs on every turn to build it. */
export interface PaymentSetup {
  catalog: Catalog;
  template: PaymentMessageTemplate;
}

export interface PaymentMessage {
  /** The terms, then each method, or the chosen one and its closing. */
  messages: string[];
  /** Asked only of a contact who has not chosen. */
  question: string | null;
}

/** The offering's method of that id: a choice the offering does not have is no choice. */
export const methodOf = (offering: Offering, id: string | undefined) =>
  offering.paymentMethods?.find(method => method.id === id);

/**
 * The payment message for an offering, or undefined when the contact chose a
 * method with no `chosen` text, whose reply is the model's (specs/057 § The
 * server writes it when the payment link is recorded).
 */
export function buildPaymentMessage(
  { template }: PaymentSetup,
  offering: Offering,
  chosenId: string | undefined,
): PaymentMessage | undefined {
  const { intro, methods, money, question } = template;
  const chosen = methodOf(offering, chosenId);
  if (!chosen) {
    const options = (offering.paymentMethods ?? []).map(method =>
      fillMethod(methods[method.id]!.option, method, template),
    );
    return { messages: [intro, ...options], question };
  }
  const texts = methods[chosen.id]!;
  if (texts.chosen === undefined) return undefined;
  return {
    messages: [
      intro,
      fillMethod(texts.chosen, chosen, template),
      ...(texts.chosenClosing === undefined ? [] : [fillText(texts.chosenClosing, chosen, money)]),
    ],
    question: null,
  };
}

/** A web address, with its scheme or written as `shop.example.com/page`. */
const ADDRESS = /(?:https?:\/\/|www\.)\S|(?<![\p{L}\p{N}@])(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S/iu;
/** A figure beside a currency sign, or beside a word or code for one. */
const PRICED = /\p{Sc}\s?\d|\d\s?(?:\p{Sc}|(?:pesos|dollars|euros|pounds)\b)/iu;
const FIGURE = /\d(?:[\d.,]*\d)?/g;

const digitsOf = (text: string) => text.replace(/\D/g, '');

/** Whether the text carries a link: any address, or the bare host of an offering's page. */
function hasLink(text: string, catalog: Catalog): boolean {
  if (ADDRESS.test(text)) return true;
  const lowered = text.toLowerCase();
  return catalog.offerings.some(({ url }) => url && lowered.includes(new URL(url).hostname));
}

/**
 * Whether the text carries an amount of money: a figure beside a currency, or
 * one the catalog charges, however it is written.
 */
function hasAmount(text: string, { catalog, template }: PaymentSetup): boolean {
  if (PRICED.test(text)) return true;
  const prefix = template.money.prefix.trim().toLowerCase();
  const lowered = text.toLowerCase();
  const codes = new Set(
    catalog.offerings.flatMap(({ price }) => [price.currency.toLowerCase(), prefix]),
  );
  for (const code of codes) {
    if (code === '') continue;
    const at = lowered.split(code);
    // The code right before a figure, or right after one.
    if (at.slice(1).some(after => /^\s?\d/.test(after))) return true;
    if (code !== prefix && at.slice(0, -1).some(before => /\d\s?$/.test(before))) return true;
  }
  const charged = new Set(
    catalog.offerings
      .flatMap(({ price, paymentMethods = [] }) => [
        price.amount,
        ...paymentMethods.flatMap(method => [
          method.total.amount,
          ...(method.parts ?? []).map(part => part.amount),
        ]),
      ])
      // With the minor units written, and without them.
      .flatMap(amount => [
        String(amount),
        digitsOf(writeAmount(amount, { prefix: '', thousands: '', decimal: '' })),
      ]),
  );
  return (text.match(FIGURE) ?? []).some(figure => charged.has(digitsOf(figure)));
}

/**
 * The built messages opened by the model's first one, on the line above the
 * terms. It is left out when it carries a link or an amount, which only the
 * built message may state, or would push the terms over one message (specs/057
 * § The model's first message opens it).
 */
export function openedBy(
  first: string | undefined,
  built: PaymentMessage,
  setup: PaymentSetup,
): { messages: string[]; opened: boolean } {
  const [intro, ...rest] = built.messages as [string, ...string[]];
  const opening = first === undefined ? '' : `${first}\n\n${intro}`;
  const opened =
    first !== undefined &&
    opening.length <= MAX_MESSAGE_CHARS &&
    !hasLink(first, setup.catalog) &&
    !hasAmount(first, setup);
  return { messages: [opened ? opening : intro, ...rest], opened };
}
