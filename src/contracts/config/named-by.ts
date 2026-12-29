/**
 * The words that name a field's values, and how they are matched against the
 * conversation (specs/060). Pure, and shared by the load checks and the tool,
 * so two terms collide at load exactly when they would match the same text.
 */

/** Combining accents of Latin, Greek and Cyrillic letters, as NFD splits them off. */
const ACCENTS = /[\u0300-\u036f]/g;
const PERCENT_ENCODED = /(?:%[0-9a-f]{2})+/gi;

/**
 * Text as it is compared: percent-encoding decoded, case and accents dropped,
 * each run of white space one space. Bytes that are not UTF-8 decode to a
 * replacement character rather than throwing: a contact may paste anything.
 */
export function normalizeForNaming(text: string): string {
  return text
    .replace(PERCENT_ENCODED, run => Buffer.from(run.replaceAll('%', ''), 'hex').toString('utf8'))
    .toLowerCase()
    .normalize('NFD')
    .replace(ACCENTS, '')
    .normalize('NFC')
    .replace(/\s+/g, ' ');
}

const normalizeTerm = (term: string) => normalizeForNaming(term).trim();

const STARTS_WORD = /^[\p{L}\p{N}]/u;
const ENDS_WORD = /[\p{L}\p{N}]$/u;

/** Whether `term` is in `text`, already normalized, as whole words (specs/060 § How a term is matched). */
function matches(text: string, term: string): boolean {
  if (term === '') return false;
  const boundBefore = STARTS_WORD.test(term);
  const boundAfter = ENDS_WORD.test(term);
  for (let at = text.indexOf(term); at !== -1; at = text.indexOf(term, at + 1)) {
    const end = at + term.length;
    // Two units each way: a letter outside the basic plane takes both.
    const joinedBefore = boundBefore && ENDS_WORD.test(text.slice(Math.max(0, at - 2), at));
    const joinedAfter = boundAfter && STARTS_WORD.test(text.slice(end, end + 2));
    if (!joinedBefore && !joinedAfter) return true;
  }
  return false;
}

/** Whether any of `terms` is named in any of `texts`. */
export function isNamed(terms: readonly string[], texts: readonly string[]): boolean {
  const wanted = terms.map(normalizeTerm);
  return texts.some(text => {
    const normalized = normalizeForNaming(text);
    return wanted.some(term => matches(normalized, term));
  });
}

/**
 * Terms that prove nothing, being blank, or that would prove two things at
 * once, compared as they are matched. `terms` is keyed by what they prove.
 */
export function termMistakes(where: string, key: string, terms: Record<string, string[]>) {
  const mistakes: string[] = [];
  const ownerOf = new Map<string, string>();
  for (const [value, listed] of Object.entries(terms)) {
    for (const term of listed) {
      const compared = normalizeTerm(term);
      if (compared === '') {
        mistakes.push(`${where} has a blank ${key} term for '${value}'`);
        continue;
      }
      const owner = ownerOf.get(compared) ?? value;
      if (owner !== value) {
        mistakes.push(`${where} has the ${key} term '${term}' for '${owner}' and '${value}'`);
      }
      ownerOf.set(compared, owner);
    }
  }
  return mistakes;
}

interface NamedField {
  id: string;
  values: string[];
  namedBy?: Record<string, string[]> | undefined;
  funnel?: boolean | undefined;
  intent?: boolean | undefined;
}

/** What is wrong with a field's `namedBy`, each naming the field (specs/060 § A tenant lists the words). */
export function namedByMistakes(field: NamedField): string[] {
  const { id, values, namedBy } = field;
  if (namedBy === undefined) return [];
  const mistakes: string[] = [];
  if (field.funnel || field.intent) {
    mistakes.push(`field '${id}' is marked "funnel" or "intent", so it may not have "namedBy"`);
  }
  for (const value of values) {
    if (!Object.hasOwn(namedBy, value) || namedBy[value]!.length === 0) {
      mistakes.push(`field '${id}' has no "namedBy" term for its value '${value}'`);
    }
  }
  for (const value of Object.keys(namedBy)) {
    if (!values.includes(value)) {
      mistakes.push(`field '${id}' has "namedBy" for '${value}', which is not one of its values`);
    }
  }
  return [...mistakes, ...termMistakes(`field '${id}'`, '"namedBy"', namedBy)];
}
