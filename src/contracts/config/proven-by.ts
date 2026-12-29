import { z } from 'zod';
import { LINK_SENT } from './funnel.ts';
import { termMistakes } from './named-by.ts';

/**
 * What the chat must hold before a funnel stage is recorded (specs/061 § The
 * tenant says what proves a stage). Strict, so a mistyped key is refused
 * rather than leaving a stage unchecked.
 */
export const ProvenBySchema = z.record(
  z.string(),
  z.strictObject({
    /** For each catalog offering, words an explanation of it uses. */
    terms: z.record(z.string(), z.array(z.string())).optional(),
    /** A price of the turn's offering. Only `true` is accepted. */
    price: z.boolean().optional(),
  }),
);
export type ProvenBy = z.infer<typeof ProvenBySchema>;

interface ProvenField {
  id: string;
  values: string[];
  provenBy?: ProvenBy | undefined;
  funnel?: boolean | undefined;
}

/** What is wrong with a field's `provenBy` within `tools.json`, each naming the field. */
export function provenByMistakes(field: ProvenField, hasOffering: boolean): string[] {
  const { id, values, provenBy } = field;
  if (provenBy === undefined) return [];
  const mistakes: string[] = [];
  if (!field.funnel) {
    mistakes.push(`field '${id}' is not marked "funnel", so it may not have "provenBy"`);
  }
  if (!hasOffering && Object.keys(provenBy).length > 0) {
    mistakes.push(`field '${id}' has "provenBy", but no field is marked "offering"`);
  }
  for (const [stage, { terms, price }] of Object.entries(provenBy)) {
    const where = `field '${id}' has a "provenBy" for '${stage}'`;
    if (!values.includes(stage)) mistakes.push(`${where}, which is not one of its values`);
    if (stage === 'new' || stage === LINK_SENT) {
      mistakes.push(`${where}, which the agent does not record`);
    }
    if ((terms === undefined) === (price === undefined)) {
      mistakes.push(`${where} that needs either "terms" or "price", not both`);
    }
    if (price === false) mistakes.push(`${where} with a "price" that is not true`);
    if (terms) mistakes.push(...termMistakes(`field '${id}'`, `"provenBy" '${stage}'`, terms));
  }
  return mistakes;
}

/** Where a field's `provenBy` terms do not cover the catalog's offerings exactly. */
export function provenByMismatches(field: ProvenField, offerings: readonly string[]): string[] {
  return Object.entries(field.provenBy ?? {}).flatMap(([stage, { terms }]) => {
    if (terms === undefined) return [];
    const where = `field '${field.id}' has "provenBy" '${stage}' terms`;
    return [
      ...offerings
        .filter(id => !Object.hasOwn(terms, id) || terms[id]!.length === 0)
        .map(id => `${where} that leave out offering '${id}'`),
      ...Object.keys(terms)
        .filter(id => !offerings.includes(id))
        .map(id => `${where} for offering '${id}', which is not in the catalog`),
    ];
  });
}
