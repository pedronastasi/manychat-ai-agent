import { z } from 'zod';
import { MAX_MESSAGE_CHARS } from '../agent.ts';
import type { Catalog, Offering, PaymentMethod } from './catalog.ts';

/**
 * The tenant's template for the message that asks for money, and how its texts
 * are filled from the catalog (specs/057). Pure, and shared by the load checks
 * and the turn, so a text is measured at load exactly as a contact reads it.
 */

const Text = z.string().refine(text => text.trim() !== '', 'may not be blank');

/**
 * Strict, here and in the catalog's methods: a mistyped optional key would
 * otherwise be dropped and leave a hole in the message.
 */
export const PaymentMessageSchema = z.strictObject({
  /** How amounts are written: `$` before, `,` between thousands, `.` before cents. */
  money: z.strictObject({
    prefix: z.string(),
    thousands: z.string(),
    decimal: z.string().min(1),
  }),
  /** The terms: joined to the model's first message, or the first one without it. */
  intro: Text,
  methods: z.record(
    z.string(),
    z.strictObject({
      /** The method beside the others, for a contact who has not chosen. */
      option: Text,
      /** The method alone. Absent: once chosen, the reply is the model's to write. */
      chosen: Text.optional(),
      /** The message after `chosen`. */
      chosenClosing: Text.optional(),
      /** Added under `option` or `chosen` when the offering's method has parts. */
      parts: Text.optional(),
    }),
  ),
  /** What the turn ends on when the contact has not chosen. */
  question: Text,
});
export type PaymentMessageTemplate = z.infer<typeof PaymentMessageSchema>;

type Money = PaymentMessageTemplate['money'];

/** An amount in minor units as the tenant writes it; the minor units only when there are any. */
export function writeAmount(amount: number, money: Money): string {
  const major = String(Math.trunc(amount / 100)).replace(/\B(?=(\d{3})+$)/g, () => money.thousands);
  const minor = amount % 100;
  return `${money.prefix}${major}${minor === 0 ? '' : money.decimal + String(minor).padStart(2, '0')}`;
}

const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;

/** What each placeholder stands for in one offering's method. */
function valuesOf(method: PaymentMethod, money: Money): Map<string, string> {
  return new Map([
    ...(method.parts ?? []).map(part => [part.id, writeAmount(part.amount, money)] as const),
    ['total', writeAmount(method.total.amount, money)],
    ...(method.url === undefined ? [] : [['url', method.url] as const]),
  ]);
}

/** A text of the template with its placeholders filled for one offering's method. */
export function fillText(text: string, method: PaymentMethod, money: Money): string {
  const values = valuesOf(method, money);
  return text.replace(PLACEHOLDER, (written, name: string) => values.get(name.trim()) ?? written);
}

/** `option` or `chosen` filled, with the parts under it when the method has any. */
export function fillMethod(text: string, method: PaymentMethod, template: PaymentMessageTemplate) {
  const { money } = template;
  const parts = method.parts ? template.methods[method.id]?.parts : undefined;
  return [text, ...(parts === undefined ? [] : [parts])]
    .map(line => fillText(line, method, money))
    .join('\n');
}

/** Why one offering's payment methods could not be told to a contact (specs/057). */
export function paymentMethodMistakes(offering: Offering): string[] {
  const { id, price, url, paymentMethods: methods } = offering;
  if (methods === undefined) return [];
  const mistakes = methods.flatMap(method => {
    const where = `payment method '${method.id}' of offering '${id}'`;
    const parts = method.parts?.reduce((sum, part) => sum + part.amount, 0);
    return [
      ...(method.total.currency === price.currency
        ? []
        : [`${where} has a total in another currency than the offering's price`]),
      ...(parts === undefined || parts === method.total.amount
        ? []
        : [`${where} has parts that do not add up to its total`]),
      // The link specs/023 and specs/056 look for in a reply is the offering's.
      ...(method.url === undefined || method.url === url
        ? []
        : [`${where} has a url that is not the offering's own url`]),
    ];
  });
  if (!methods.some(method => method.url !== undefined)) {
    mistakes.push(`offering '${id}' has no payment method with a url`);
  }
  if (!methods.some(method => method.total.amount === price.amount)) {
    mistakes.push(`the price of offering '${id}' is not the total of any of its payment methods`);
  }
  return mistakes;
}

/** Every payment method id the catalog uses, once: what a `paymentMethod` field's values are. */
export const paymentMethodIds = (catalog: Catalog): string[] => [
  ...new Set(
    catalog.offerings.flatMap(offering => (offering.paymentMethods ?? []).map(({ id }) => id)),
  ),
];

/** What is wrong with one text of a method, filled for one offering that uses it. */
function textMistakes(
  name: string,
  text: string,
  method: PaymentMethod,
  template: PaymentMessageTemplate,
): string[] {
  const values = valuesOf(method, template.money);
  const names = [...text.matchAll(PLACEHOLDER)].map(match => match[1]!.trim());
  const required =
    name === 'parts'
      ? (method.parts ?? []).map(part => part.id)
      : name === 'chosenClosing'
        ? []
        : ['total', ...(method.url === undefined ? [] : ['url'])];
  return [
    ...required.filter(id => !names.includes(id)).map(id => `"${name}" leaves out {{${id}}}`),
    ...[...new Set(names)]
      .filter(id => !values.has(id))
      .map(id => `"${name}" has {{${id}}}, which cannot be filled`),
    ...(/\{\{|\}\}/.test(text.replace(PLACEHOLDER, ''))
      ? [`"${name}" has a placeholder that is not closed`]
      : []),
  ];
}

const tooLong = (text: string) => text.length > MAX_MESSAGE_CHARS;

/** Every hole the template would leave for one offering's method (specs/057 § A payment message with a hole). */
function methodTextMistakes(method: PaymentMethod, template: PaymentMessageTemplate): string[] {
  const texts = Object.hasOwn(template.methods, method.id)
    ? template.methods[method.id]
    : undefined;
  if (!texts) return ['has no entry in "methods"'];
  const { option, chosen, chosenClosing, parts } = texts;
  const mistakes = [
    ...textMistakes('option', option, method, template),
    ...(chosen === undefined ? [] : textMistakes('chosen', chosen, method, template)),
    ...(chosenClosing === undefined
      ? []
      : textMistakes('chosenClosing', chosenClosing, method, template)),
  ];
  if (method.parts) {
    mistakes.push(
      ...(parts === undefined
        ? ['has parts, but no "parts" text']
        : textMistakes('parts', parts, method, template)),
    );
  }
  const filled = [
    ['option', fillMethod(option, method, template)],
    ...(chosen === undefined ? [] : [['chosen', fillMethod(chosen, method, template)]]),
    ...(chosenClosing === undefined
      ? []
      : [['chosenClosing', fillText(chosenClosing, method, template.money)]]),
  ] as [string, string][];
  return [
    ...mistakes,
    ...filled
      .filter(([, text]) => tooLong(text))
      .map(([name]) => `"${name}" is longer than one message once filled`),
  ];
}

/** What the template gets wrong against the catalog and the tenant's flows (specs/057, C6). */
export function paymentMessageMistakes(
  template: PaymentMessageTemplate | undefined,
  catalog: Catalog,
  flows: readonly { role?: string | undefined; silent?: boolean | undefined }[],
): string[] {
  if (template === undefined) return [];
  const mistakes = flows.some(flow => flow.role === 'payment_link' && flow.silent)
    ? []
    : ['needs a "payment_link" flow marked "silent" in tools.json'];
  // They belong to no method, so nothing could fill a placeholder there.
  for (const name of ['intro', 'question'] as const) {
    if (/\{\{|\}\}/.test(template[name])) mistakes.push(`"${name}" may not have a placeholder`);
    if (tooLong(template[name])) mistakes.push(`"${name}" is longer than one message`);
  }
  for (const offering of catalog.offerings) {
    if (offering.paymentMethods === undefined) {
      mistakes.push(`offering '${offering.id}' has no "paymentMethods" in catalog.json`);
    }
    for (const method of offering.paymentMethods ?? []) {
      mistakes.push(
        ...methodTextMistakes(method, template).map(
          mistake => `method '${method.id}' for offering '${offering.id}': ${mistake}`,
        ),
      );
    }
  }
  // A text no offering uses was never filled above, so nothing has checked it.
  const used = catalog.offerings.flatMap(offering => offering.paymentMethods ?? []);
  for (const [id, { parts }] of Object.entries(template.methods)) {
    const uses = used.filter(method => method.id === id);
    if (uses.length === 0) {
      mistakes.push(`method '${id}' is in "methods", but no offering has it`);
    } else if (parts !== undefined && !uses.some(method => method.parts)) {
      mistakes.push(`method '${id}' has a "parts" text, but no offering splits it`);
    }
  }
  return mistakes.map(mistake => `paymentMessage: ${mistake}`);
}
