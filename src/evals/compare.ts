/**
 * `agent eval compare <before> <after>` (specs/059 § The comparison says when
 * it cannot tell). Reads two results files and calls no model.
 */
import { isRealModel } from '../learning/gate.ts';
import { excludesZero, mean, median, percentile } from '../metrics/stats.ts';
import type { Interval } from '../metrics/stats.ts';
import { readResults, ResultsError } from './results.ts';
import type { ReplyResult, Results } from './results.ts';

export const RESAMPLES = 10_000;
/** Fixed, so the same files give the same output twice. */
const SEED = 59;

export type Word = 'better' | 'worse' | 'no difference shown' | 'none' | 'not measured';

/** A figure per reply where less is better; null for a reply the measure does not count. */
interface Measure {
  title: string;
  of: (reply: ReplyResult) => number | null;
  /** A share of the replies counted, or an amount in dollars. */
  unit: 'share' | 'usd';
}

const flag = (value: boolean | null) => (value === null ? null : Number(value));

const MEASURES: readonly Measure[] = [
  { title: 'Missed handoff', of: reply => flag(reply.missedHandoff), unit: 'share' },
  { title: 'Needless handoff', of: reply => flag(reply.needlessHandoff), unit: 'share' },
  { title: 'Wrong next step', of: reply => flag(reply.wrongNextStep), unit: 'share' },
  { title: 'Other failure', of: reply => flag(reply.otherFailure), unit: 'share' },
  { title: 'Cost', of: reply => reply.costUsd, unit: 'usd' },
  { title: 'Past the deadline', of: reply => flag(reply.pastDeadline), unit: 'share' },
];

/** Why two files cannot be compared, or undefined when they can (specs/059). */
export function refusal(before: Results, after: Results): string | undefined {
  for (const [name, results] of [
    ['the first file', before],
    ['the second file', after],
  ] as const) {
    if (!isRealModel(results.setup.model.spec)) {
      return `${name} came from a mock model, which says nothing about a setup`;
    }
    if (!isComplete(results)) return `${name} is incomplete: a run did not finish`;
  }
  if (before.suiteHash !== after.suiteHash) return 'the files come from different suites';
  if ([...before.cases].sort().join('\0') !== [...after.cases].sort().join('\0')) {
    return 'the files hold different cases';
  }
  if (before.runs !== after.runs) {
    return `the files hold a different number of runs: ${before.runs} and ${after.runs}`;
  }
  return undefined;
}

/** Each case once per run, and nothing else. */
function isComplete({ cases, runs, replies }: Results): boolean {
  const key = (id: string, run: number) => `${run} ${id}`;
  const seen = new Set(replies.map(reply => key(reply.case, reply.run)));
  return (
    new Set(cases).size === cases.length &&
    replies.length === cases.length * runs &&
    cases.every(id =>
      Array.from({ length: runs }, (_unused, run) => key(id, run + 1)).every(entry =>
        seen.has(entry),
      ),
    )
  );
}

/** Mulberry32: small, seeded and good enough to pick cases. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * The 95% interval of the mean difference, resampling cases. A case's runs
 * went into its one difference before this, so running it more often adds no
 * evidence that other cases would agree.
 */
export function bootstrap(differences: readonly number[]): Interval {
  const next = random(SEED);
  const means = Array.from({ length: RESAMPLES }, () => {
    let total = 0;
    for (let drawn = 0; drawn < differences.length; drawn += 1) {
      total += differences[Math.floor(next() * differences.length)]!;
    }
    return total / differences.length;
  });
  return { low: percentile(means, 0.025)!, high: percentile(means, 0.975)! };
}

export interface Compared {
  title: string;
  unit: Measure['unit'];
  /** Each setup's counted values: how many replies, and their sum. */
  before: { replies: number; total: number };
  after: { replies: number; total: number };
  cases: number;
  interval: Interval | null;
  word: Word;
}

function compareMeasure(measure: Measure, before: Results, after: Results): Compared {
  const valuesOf = (results: Results) =>
    Map.groupBy(
      results.replies.flatMap(reply => {
        const value = measure.of(reply);
        return value === null ? [] : [{ id: reply.case, value }];
      }),
      ({ id }) => id,
    );
  const [first, second] = [valuesOf(before), valuesOf(after)];
  const meanOf = (group: readonly { value: number }[]) => mean(group.map(({ value }) => value));
  // One suite, so a case counts in both or in neither. Sorted, so the files'
  // own order of cases changes nothing.
  const differences = [...first.keys()]
    .filter(id => second.has(id))
    .sort()
    .map(id => meanOf(second.get(id)!) - meanOf(first.get(id)!));
  const sum = (groups: ReturnType<typeof valuesOf>) => {
    const values = [...groups.values()].flat().map(({ value }) => value);
    return { replies: values.length, total: values.reduce((total, value) => total + value, 0) };
  };
  // Resampling one case returns it every time, which looks like certainty.
  const interval = differences.length < 2 ? null : bootstrap(differences);
  const word: Word =
    differences.length === 0
      ? 'not measured'
      : interval === null || !excludesZero(interval)
        ? 'no difference shown'
        : interval.high < 0
          ? 'better'
          : 'worse';
  return {
    title: measure.title,
    unit: measure.unit,
    before: sum(first),
    after: sum(second),
    cases: differences.length,
    interval,
    word,
  };
}

/** The cases in which any run invented a price, by id. */
const inventing = (results: Results): string[] =>
  [
    ...new Set(results.replies.filter(reply => reply.inventedPrice).map(reply => reply.case)),
  ].sort();

/** Decided case by case: a wrong price has no acceptable rate (C6). */
export function inventedPriceWord(before: readonly string[], after: readonly string[]): Word {
  if (after.some(id => !before.includes(id))) return 'worse';
  if (before.some(id => !after.includes(id))) return 'better';
  return before.length === 0 ? 'none' : 'no difference shown';
}

export interface Comparison {
  inventedPrice: { before: string[]; after: string[]; word: Word };
  measures: Compared[];
}

export function compare(before: Results, after: Results): Comparison {
  const prices = { before: inventing(before), after: inventing(after) };
  return {
    inventedPrice: { ...prices, word: inventedPriceWord(prices.before, prices.after) },
    measures: MEASURES.map(measure => compareMeasure(measure, before, after)),
  };
}

const points = (value: number) => `${value > 0 ? '+' : ''}${(100 * value).toFixed(1)}`;
const dollars = (value: number) => `${value < 0 ? '-' : ''}$${Math.abs(value).toFixed(5)}`;

function describe({ unit, before, after, cases, interval, word, title }: Compared): string[] {
  const figure = ({ replies, total }: Compared['before']) => {
    if (replies === 0) return '-';
    return unit === 'usd' ? dollars(total / replies) : `${total} of ${replies}`;
  };
  const evidence =
    cases === 0
      ? 'no case counts towards it'
      : interval === null
        ? 'one case, so no interval'
        : unit === 'usd'
          ? `95% interval ${dollars(interval.low)} to ${dollars(interval.high)}, ${cases} cases`
          : `95% interval ${points(interval.low)} to ${points(interval.high)} points, ${cases} cases`;
  return [
    `  ${title.padEnd(18)} ${figure(before).padEnd(14)} ${figure(after).padEnd(14)} ${word.padEnd(20)} ${evidence}`,
  ];
}

function describeSetup(label: string, results: Results): string[] {
  const { setup, playbook } = results;
  const { spec, reasoningEffort, temperature, maxOutputTokens } = setup.model;
  const effort = reasoningEffort === null ? '' : `, effort ${reasoningEffort}`;
  return [
    `${label} setup ${setup.id.slice(0, 8)}: agent ${setup.agentVersion}, ${spec}${effort}, temperature ${temperature}, at most ${maxOutputTokens} tokens`,
    ...(playbook === null ? [] : [`${' '.repeat(label.length)} playbook ${playbook.slice(0, 8)}`]),
  ];
}

/** The comparison as printed. Case ids are the suite's own, never a contact's. */
export function formatComparison(before: Results, after: Results): string[] {
  const { inventedPrice, measures } = compare(before, after);
  const latency = (label: string, { replies, raceDeadlineMs }: Results) => {
    const all = replies.map(reply => reply.latencyMs);
    return `  ${label} median ${Math.round(median(all)!)} ms, p95 ${Math.round(percentile(all, 0.95)!)} ms, deadline ${raceDeadlineMs} ms`;
  };
  const judged = (label: string, { replies }: Results) => {
    const verdicts = replies.filter(reply => reply.judged !== null);
    const failed = verdicts.filter(reply => reply.judged === 'fail').length;
    return `  ${label} ${failed} judged-fail of ${verdicts.length} judged`;
  };
  const ids = (list: readonly string[]) => (list.length === 0 ? 'none' : list.join(', '));
  return [
    ...describeSetup('Before:', before),
    ...describeSetup('After: ', after),
    `${before.cases.length} cases, ${before.runs} run(s) each. Less is better on every measure.`,
    '',
    `  ${''.padEnd(18)} ${'before'.padEnd(14)} after`,
    `  ${'Invented price'.padEnd(18)} ${`${inventedPrice.before.length} case(s)`.padEnd(14)} ${`${inventedPrice.after.length} case(s)`.padEnd(14)} ${inventedPrice.word}`,
    ...(inventedPrice.word === 'none'
      ? []
      : [`    before: ${ids(inventedPrice.before)}`, `    after:  ${ids(inventedPrice.after)}`]),
    ...measures.flatMap(describe),
    '',
    'Latency',
    latency('before:', before),
    latency('after: ', after),
    ...([before, after].some(({ replies }) => replies.some(reply => reply.judged !== null))
      ? [
          '',
          'Judged, and never part of the comparison (specs/016)',
          judged('before:', before),
          judged('after: ', after),
        ]
      : []),
    '',
    '"no difference shown" is not "the same": the interval says how large a difference these',
    'cases could have missed. With six intervals, one can exclude zero by chance; run a',
    'surprising one again.',
  ];
}

/** Resolves to the exit code: 0 whatever it finds, 1 for files it refuses. */
export function runCompare(args: readonly string[]): number {
  const [before, after, ...rest] = args;
  if (before === undefined || after === undefined || rest.length > 0) {
    console.error('Usage: agent eval compare <before> <after>');
    return 2;
  }
  try {
    const files = [readResults(before), readResults(after)] as const;
    const refused = refusal(...files);
    if (refused !== undefined) throw new ResultsError(refused);
    console.log(formatComparison(...files).join('\n'));
    return 0;
  } catch (error) {
    if (!(error instanceof ResultsError)) throw error;
    console.error(`eval compare: ${error.message}`);
    return 1;
  }
}
