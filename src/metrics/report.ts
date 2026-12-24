import type { Breakdown, FunnelRow, Line, Paid, Unaccounted } from './funnel.ts';
import { excludesZero, formatRate, median, newcombe, percentile } from './stats.ts';
import type { Rate } from './stats.ts';

/** One titled row, as printed. */
export interface TitledRow {
  title: string;
  row: FunnelRow;
}

/** One period's figures. */
export interface Period {
  /** The first Monday and the last Sunday, both included. */
  first: string;
  last: string;
  total: FunnelRow;
  unaccounted: Unaccounted;
}

export interface Report extends Period {
  rows: readonly TitledRow[];
  bySetup: boolean;
  timeZone: string;
  paidWithinDays: number;
  paid: Paid;
  /** The period before, with `--compare`. */
  before?: (Period & { paid: Paid }) | undefined;
}

const LABEL_WIDTH = 18;
const line = (label: string, value: string) => `  ${label.padEnd(LABEL_WIDTH)} ${value}`;
const isRate = (value: Line<Rate>): value is Rate => typeof value !== 'string';
const rate = (value: Line<Rate>) => (isRate(value) ? formatRate(value) : value);

/** A breakdown's lines under its own, largest first. */
function parts(value: Line<Breakdown>, what: string): string[] {
  if (typeof value === 'string' || value.by.size === 0) return [];
  const entries = [...value.by].sort(
    ([firstName, first], [secondName, second]) =>
      second - first || firstName.localeCompare(secondName, 'en'),
  );
  const adds = entries.reduce((total, [, count]) => total + count, 0);
  return [
    ...entries.map(([name, count]) => `    ${name}: ${count}`),
    ...(adds > value.count ? [`    (one contact can be under several ${what})`] : []),
  ];
}

const seconds = (ms: number | null) => (ms === null ? '-' : `${(ms / 1000).toFixed(1)} s`);
const cost = (row: FunnelRow) =>
  row.costPerContactUsd === null ? '-' : `$${row.costPerContactUsd.toFixed(4)}`;
const latency = (row: FunnelRow) =>
  `median ${seconds(median(row.latenciesMs))}, p95 ${seconds(percentile(row.latenciesMs, 0.95))}`;

function printRow({ title, row }: TitledRow, bySetup: boolean): string[] {
  return [
    '',
    `${title}${row.open ? '   open: Paid can still rise' : ''}`,
    line('Contacts', String(row.contacts)),
    line('Prospects', rate(row.prospects)),
    line('Price given', rate(row.priceGiven)),
    line('Link sent', rate(row.linkSent)),
    line('Paid', rate(row.paid)),
    ...parts(row.paid, 'items'),
    line('Already bought', String(row.alreadyBought)),
    line('Handed off', rate(row.handedOff)),
    ...parts(row.handedOff, 'reasons'),
    line('Cost per contact', cost(row)),
    line('Model latency', latency(row)),
    ...(bySetup ? [line('Other setup later', `${row.otherSetup} of ${row.contacts}`)] : []),
  ];
}

function sourceNotes(paid: Paid): string[] {
  switch (paid.source) {
    case 'sales_system':
      return ['Purchases come from the sales system at PURCHASES_URL.'];
    case 'tag':
      return [
        'Paid comes from the learning.convertedTag tag, which has no date: every tagged prospect',
        'counts as paid, and buyers could not be taken out of Prospects.',
      ];
    case 'none':
      return [
        'No source of purchases is configured, so buyers could not be taken out of Prospects.',
      ];
    case 'failed':
      return ['Purchases could not be read, so no line that needs them is printed as a number.'];
  }
}

/** The lines `--compare` sets side by side; the word goes to a rate both periods counted. */
function printComparison(before: Period, now: Period): string[] {
  const row = (label: string, first: string, second: string, word = '') =>
    `  ${label.padEnd(LABEL_WIDTH)} ${first.padEnd(36)} ${second.padEnd(36)} ${word}`.trimEnd();
  const rates = [
    ['Prospects', 'prospects'],
    ['Price given', 'priceGiven'],
    ['Link sent', 'linkSent'],
    ['Paid', 'paid'],
    ['Handed off', 'handedOff'],
  ] as const;
  const compared = (label: string, key: (typeof rates)[number][1]) => {
    const [first, second] = [before.total[key], now.total[key]];
    const word =
      isRate(first) && isRate(second) && first.of > 0 && second.of > 0
        ? excludesZero(newcombe(first, second))
          ? 'difference shown'
          : 'no difference shown'
        : '';
    return row(label, rate(first), rate(second), word);
  };
  const plain = (label: string, read: (period: Period) => string) =>
    row(label, read(before), read(now));
  return [
    '',
    'Compared with the period before',
    row('', `${before.first} to ${before.last}`, `${now.first} to ${now.last}`),
    plain('Contacts', period => String(period.total.contacts)),
    ...rates.map(([label, key]) => compared(label, key)),
    plain('Already bought', period => String(period.total.alreadyBought)),
    plain('Other purchases', period => String(period.unaccounted.otherPurchases)),
    plain('Unlinked', period => String(period.unaccounted.unlinked)),
    plain('Cost per contact', period => cost(period.total)),
    plain('Model latency', period => latency(period.total)),
  ];
}

/** The report as printed: counts, setup ids, versions and dates, never a contact (C5). */
export function formatReport(report: Report): string[] {
  const { before } = report;
  return [
    `Contacts whose first message came from ${report.first} to ${report.last} (${report.timeZone}).`,
    `Paid: a first purchase no later than ${report.paidWithinDays} days after becoming a prospect.`,
    ...sourceNotes(report.paid),
    ...(before && before.paid.source !== report.paid.source
      ? ['For the period before:', ...sourceNotes(before.paid)]
      : []),
    ...(before
      ? [
          'The two periods also differ in adverts, prices and season, so a difference between them',
          'is not proof of what caused it.',
        ]
      : []),
    ...report.rows.flatMap(entry => printRow(entry, report.bySetup)),
    ...printRow({ title: 'Total', row: report.total }, report.bySetup),
    line('Other purchases', String(report.unaccounted.otherPurchases)),
    line('Unlinked', String(report.unaccounted.unlinked)),
    ...(before ? printComparison(before, report) : []),
  ];
}
