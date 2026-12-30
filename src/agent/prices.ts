import type { Offering } from '../contracts/config.ts';

/** How a price written in a text is read, and compared with the catalog's. */

/** Numbers with a currency cue nearby, e.g. "$45.000", "45000 pesos". */
export const PRICE_PATTERN = /(?:\$\s?)([\d][\d.,]{2,})|([\d][\d.,]{2,})\s?(?:pesos|ars|usd)/gi;

/** Digits only, so "45.000", "45,000" and "45000" compare equal. */
export const digits = (value: string) => value.replace(/[.,]/g, '');

/** The prices a text writes, as they are compared. */
export const pricesIn = (text: string): string[] =>
  [...text.matchAll(PRICE_PATTERN)].map(match => digits((match[1] ?? match[2] ?? '').trim()));

/** Every way an amount in minor units may be written, as it is compared. */
export function writtenForms(amount: number): string[] {
  const major = amount / 100;
  return [
    String(major),
    String(amount),
    major.toLocaleString('es-AR'),
    major.toLocaleString('en-US'),
  ].map(digits);
}

/**
 * Whether any text holds a price of the offering: its own, a payment method's
 * total, or an amount in its description. A part is not one: a deposit does
 * not say what the course costs (specs/061 § The tenant says what proves a
 * stage).
 */
export function statesPrice(texts: readonly string[], offering: Offering): boolean {
  const { price, paymentMethods = [], description } = offering;
  const prices = new Set([
    ...[price, ...paymentMethods.map(({ total }) => total)].flatMap(({ amount }) =>
      writtenForms(amount),
    ),
    ...pricesIn(description),
  ]);
  return texts.some(text => pricesIn(text).some(written => prices.has(written)));
}
