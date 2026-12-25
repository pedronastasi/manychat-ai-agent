import { z } from 'zod';
import { ToolEntryId, uniqueIds } from './entries.ts';
import { paymentMethodMistakes } from './payment-message.ts';

/** Prices are integers in minor units with an explicit currency (specs/003). */
export const Money = z.object({
  amount: z.number().int().nonnegative().describe('Minor units, e.g. cents.'),
  currency: z.string().length(3).describe('ISO 4217, e.g. ARS, USD.'),
});
export type Money = z.infer<typeof Money>;

/** One of the amounts a total is paid in, inside the total and never on top of it. */
const PaymentPart = z.strictObject({
  id: ToolEntryId.refine(
    id => id !== 'total' && id !== 'url',
    '"total" and "url" are the method\'s own placeholders',
  ),
  amount: z.number().int().positive(),
});

/**
 * One way to pay the offering: what the contact pays in all, the page if it has
 * one, and the parts it is paid in if it can be split (specs/057 § Each
 * offering lists its payment methods).
 */
export const PaymentMethodSchema = z.strictObject({
  id: ToolEntryId,
  total: Money,
  url: z.string().url().optional(),
  parts: z.array(PaymentPart).min(1).refine(uniqueIds, 'part ids must be unique').optional(),
});
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const OfferingSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  price: Money,
  // Optional: a product has neither, and a required null is a course-shaped
  // hole every other tenant would have to fill (specs/042).
  durationHours: z.number().positive().nullable().default(null),
  schedule: z.string().nullable().default(null),
  url: z.string().url().nullable().default(null),
  /**
   * What the payment message is built from (specs/057). At most two: with the
   * terms before them, that is what fits in a reply.
   */
  paymentMethods: z
    .array(PaymentMethodSchema)
    .min(1)
    .max(2)
    .refine(uniqueIds, 'payment method ids must be unique')
    .optional(),
});
export type Offering = z.infer<typeof OfferingSchema>;

/**
 * A way to pay the tenant has published: instalments, a deposit, a
 * private-class rate. A catalog fact the agent may present, not a negotiation
 * (specs/023 § Objections are answered from the catalog).
 */
export const PaymentOptionSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
});
export type PaymentOption = z.infer<typeof PaymentOptionSchema>;

export const CatalogSchema = z.object({
  businessName: z.string().min(1),
  currency: z.string().length(3),
  offerings: z
    .array(OfferingSchema)
    .min(1)
    .superRefine((offerings, context) => {
      for (const [index, offering] of offerings.entries()) {
        for (const message of paymentMethodMistakes(offering)) {
          context.addIssue({ code: 'custom', message, path: [index, 'paymentMethods'] });
        }
      }
    }),
  faq: z.array(z.object({ question: z.string(), answer: z.string() })).default([]),
  paymentOptions: z
    .array(PaymentOptionSchema)
    .default([])
    .refine(
      options => new Set(options.map(option => option.id)).size === options.length,
      'payment option ids must be unique',
    ),
});
export type Catalog = z.infer<typeof CatalogSchema>;
