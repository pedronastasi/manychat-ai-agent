const DAY_MS = 86_400_000;

/** How far the zone's clock is ahead of UTC at an instant. */
function zoneOffset(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find(entry => entry.type === type)?.value);
  const local = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return local - Math.floor(at / 1000) * 1000;
}

/** The instant a local day starts. `day` is that date's midnight, written as UTC. */
function startOfDay(day: number, timeZone: string): Date {
  // Twice: the offset at the first guess can be the one of the other side of
  // a clock change.
  const guess = day - zoneOffset(day, timeZone);
  return new Date(day - zoneOffset(guess, timeZone));
}

export interface Week {
  /** The Monday it starts on, in the zone, as `2026-01-05`. */
  label: string;
  /** Included. */
  from: Date;
  /** Not included. */
  to: Date;
}

/**
 * The `count` weeks, Monday to Sunday in `timeZone`, that ended before the
 * present one began, oldest first. `skip` leaves out that many more recent
 * ones: the period before.
 */
export function fullWeeks(now: Date, timeZone: string, count: number, skip = 0): Week[] {
  const local = now.getTime() + zoneOffset(now.getTime(), timeZone);
  const today = Math.floor(local / DAY_MS) * DAY_MS;
  const thisMonday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY_MS;
  return Array.from({ length: count }, (_unused, index) => {
    const monday = thisMonday - (count - index + skip) * 7 * DAY_MS;
    return {
      label: new Date(monday).toISOString().slice(0, 10),
      from: startOfDay(monday, timeZone),
      to: startOfDay(monday + 7 * DAY_MS, timeZone),
    };
  });
}
