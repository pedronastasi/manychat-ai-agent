/** The normal quantile of a two-sided 95% interval. */
const QUANTILE = 1.959964;

/** Below this many in the denominator a rate is printed as its count alone (specs/059). */
export const MIN_FOR_PERCENT = 20;

export interface Rate {
  count: number;
  of: number;
}

export interface Interval {
  low: number;
  high: number;
}

/** The 95% Wilson interval of a rate, which stays sensible near 0% and 100%. */
export function wilson({ count, of }: Rate): Interval {
  if (of === 0) return { low: 0, high: 1 };
  const share = count / of;
  const spread = QUANTILE ** 2 / of;
  const centre = (share + spread / 2) / (1 + spread);
  const margin =
    (QUANTILE * Math.sqrt((share * (1 - share)) / of + spread / (4 * of))) / (1 + spread);
  return { low: Math.max(0, centre - margin), high: Math.min(1, centre + margin) };
}

/** The 95% interval of `after` less `before`: Newcombe's, from the two Wilson ones. */
export function newcombe(before: Rate, after: Rate): Interval {
  const [first, second] = [before, after].map(rate => ({
    share: rate.of === 0 ? 0 : rate.count / rate.of,
    ...wilson(rate),
  })) as [Interval & { share: number }, Interval & { share: number }];
  const difference = second.share - first.share;
  return {
    low: difference - Math.hypot(second.share - second.low, first.high - first.share),
    high: difference + Math.hypot(second.high - second.share, first.share - first.low),
  };
}

export const excludesZero = ({ low, high }: Interval): boolean => low > 0 || high < 0;

const percent = (share: number) => `${(100 * share).toFixed(1)}%`;

/** `24 of 65   36.9% (26.2% to 49.1%)`, or the count alone when there are too few. */
export function formatRate(rate: Rate): string {
  const count = `${rate.count} of ${rate.of}`;
  if (rate.of < MIN_FOR_PERCENT) return count;
  const { low, high } = wilson(rate);
  return `${count}   ${percent(rate.count / rate.of)} (${percent(low)} to ${percent(high)})`;
}

/** The value `share` of the way through the sorted values, by nearest rank. Null for none. */
export function percentile(values: readonly number[], share: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)]!;
}

export const mean = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0) / values.length;

/** The median, midway between the middle two when there are two. Null for none. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const middle = sorted.length / 2;
  return Number.isInteger(middle)
    ? mean([sorted[middle - 1]!, sorted[middle]!])
    : sorted[Math.floor(middle)]!;
}
