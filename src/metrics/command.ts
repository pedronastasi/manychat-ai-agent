import { parseArgs } from 'node:util';
import { and, eq, inArray } from 'drizzle-orm';
import { paymentLinkFlow } from '../agent/tools.ts';
import { manychatClientFor } from '../channels/manychat/client.ts';
import { loadEnv, loadTenantConfig, reservedNames } from '../config/loader.ts';
import type { TenantConfig } from '../config/loader.ts';
import { NO_TOOLS } from '../contracts/config.ts';
import type { Env } from '../contracts/config.ts';
import type { Database } from '../db/client.ts';
import { setups } from '../db/schema.ts';
import { readTags } from '../learning/cohort.ts';
import { openDatabase } from '../learning/database.ts';
import { contactsOf, funnelRow, NO_AGENT_TURN, unaccounted, UNRECORDED } from './funnel.ts';
import type { ContactFacts, FunnelRules, Paid } from './funnel.ts';
import { purchaseLookupFor, PurchasesUnavailable } from './purchases.ts';
import type { ContactRecords, PurchaseLookup } from './purchases.ts';
import { formatReport } from './report.ts';
import type { Period, Report, TitledRow } from './report.ts';
import { fullWeeks } from './weeks.ts';
import type { Week } from './weeks.ts';

/** How many full weeks a report covers when `--weeks` does not say. */
export const DEFAULT_WEEKS = 8;
/** A year: the longest period a sales system is asked about at once. */
export const MAX_WEEKS = 52;

const USAGE = `Usage: agent metrics report [--weeks <1-${MAX_WEEKS}>] [--by setup] [--compare]`;

export interface ReportOptions {
  weeks: number;
  bySetup: boolean;
  compare: boolean;
}

/** The command's options, or undefined when they are not ones it has. */
export function reportOptions(args: readonly string[]): ReportOptions | undefined {
  try {
    const { values } = parseArgs({
      args: [...args],
      options: {
        weeks: { type: 'string', default: String(DEFAULT_WEEKS) },
        by: { type: 'string' },
        compare: { type: 'boolean', default: false },
      },
    });
    const weeks = /^\d+$/.test(values.weeks) ? Number(values.weeks) : 0;
    if (weeks < 1 || weeks > MAX_WEEKS) return undefined;
    if (values.by !== undefined && values.by !== 'setup') return undefined;
    return { weeks, bySetup: values.by === 'setup', compare: values.compare };
  } catch {
    return undefined;
  }
}

export interface ReportDeps {
  db: Database;
  tenantId: string;
  config: TenantConfig;
  /** The channel's contact records: phones for the sales system, or tags without one. */
  contacts: ContactRecords;
  /** The tenant's sales system, when `PURCHASES_URL` names one. */
  purchases: PurchaseLookup | undefined;
  pace?: ((ms: number) => Promise<void>) | undefined;
}

/** Who bought, among the contacts with a `prospect` write: nobody else is asked about. */
async function paidOf(
  { config, contacts, purchases, pace }: ReportDeps,
  facts: readonly ContactFacts[],
  period: { from: Date; to: Date },
): Promise<Paid> {
  const subscriberIds = facts
    .filter(contact => contact.prospectAt !== null)
    .map(contact => contact.subscriberId);
  if (purchases) {
    try {
      return { source: 'sales_system', found: await purchases({ ...period, subscriberIds }) };
    } catch (error) {
      if (!(error instanceof PurchasesUnavailable)) throw error;
      return { source: 'failed', reason: error.message };
    }
  }
  const tag = config.rules.learning?.convertedTag;
  if (tag === undefined) return { source: 'none' };
  const tagged = new Set<string>();
  for await (const { subscriberId, tags } of readTags(subscriberIds, contacts, pace)) {
    if (tags === undefined) {
      return { source: 'failed', reason: "a contact's tags could not be read from the channel" };
    }
    if (tags.includes(tag)) tagged.add(subscriberId);
  }
  return { source: 'tag', tagged };
}

/** Reads and counts the report (specs/059 § The report follows contacts from first message to purchase). */
export async function buildReport(
  deps: ReportDeps,
  options: ReportOptions,
  now = new Date(),
): Promise<Report> {
  const metrics = deps.config.rules.metrics;
  if (!metrics) throw new Error('rules.json has no "metrics" block');
  const tools = deps.config.tools ?? NO_TOOLS;
  const rules: FunnelRules = {
    paidWithinDays: metrics.paidWithinDays,
    hasPaymentLink: paymentLinkFlow(tools) !== undefined,
  };

  const read = async (weeks: readonly Week[]) => {
    const span = { from: weeks[0]!.from, to: weeks.at(-1)!.to };
    const facts = await contactsOf(deps.db, deps.tenantId, tools, span);
    const paid = await paidOf(deps, facts, span);
    const lastDay = new Date(Date.parse(weeks.at(-1)!.label) + 6 * 86_400_000);
    const period: Period & { paid: Paid } = {
      first: weeks[0]!.label,
      last: lastDay.toISOString().slice(0, 10),
      total: funnelRow(facts, paid, rules, now),
      unaccounted: unaccounted(facts, paid, rules, span),
      paid,
    };
    return { facts, paid, period };
  };

  const weeks = fullWeeks(now, metrics.timeZone, options.weeks);
  const { facts, paid, period } = await read(weeks);
  const row = (title: string, members: readonly ContactFacts[]): TitledRow => ({
    title,
    row: funnelRow(members, paid, rules, now),
  });
  const rows = options.bySetup
    ? await setupRows(deps, facts, row)
    : weeks.map(week =>
        row(
          `Week of ${week.label}`,
          facts.filter(
            ({ firstMessageAt }) => firstMessageAt >= week.from && firstMessageAt < week.to,
          ),
        ),
      );
  const before = options.compare
    ? (await read(fullWeeks(now, metrics.timeZone, options.weeks, options.weeks))).period
    : undefined;
  return {
    ...period,
    rows,
    bySetup: options.bySetup,
    timeZone: metrics.timeZone,
    paidWithinDays: metrics.paidWithinDays,
    before,
  };
}

/** One row per setup, in the order they were first used, and last the contacts with none. */
async function setupRows(
  { db, tenantId }: ReportDeps,
  facts: readonly ContactFacts[],
  row: (title: string, members: readonly ContactFacts[]) => TitledRow,
): Promise<TitledRow[]> {
  const groups = Map.groupBy(facts, contact => contact.setup);
  const known =
    groups.size === 0
      ? []
      : await db
          .select()
          .from(setups)
          .where(and(eq(setups.tenantId, tenantId), inArray(setups.id, [...groups.keys()])))
          .orderBy(setups.firstSeenAt);
  const recorded = new Set(known.map(({ id }) => id));
  const titled = known.map(({ id, agentVersion, model, firstSeenAt }) =>
    row(
      `Setup ${id.slice(0, 8)}   agent ${agentVersion}, ${model.spec}, first used ${firstSeenAt.toISOString().slice(0, 10)}`,
      groups.get(id)!,
    ),
  );
  // A setup whose row was not written yet is still a group of its own. The
  // contacts come from the database in no order, so the rest are given one.
  const place = (id: string) => [UNRECORDED, NO_AGENT_TURN].indexOf(id);
  const rest = [...groups]
    .filter(([id]) => !recorded.has(id))
    .sort(([first], [second]) => place(first) - place(second) || first.localeCompare(second, 'en'))
    .map(([id, members]) =>
      row(/^[0-9a-f]{64}$/.test(id) ? `Setup ${id.slice(0, 8)}` : `Setup: ${id}`, members),
    );
  return [...titled, ...rest];
}

/**
 * `agent metrics report` (specs/059). Prints the report and resolves to the
 * exit code: 1 without a `metrics` block or when purchases could not be read,
 * with every line that does not need them still printed.
 */
export async function runMetricsReport(
  args: readonly string[],
  open: (env: Env, config: TenantConfig) => Promise<ReportDeps> = openReport,
  now = new Date(),
): Promise<number> {
  const options = reportOptions(args);
  if (!options) {
    console.error(USAGE);
    return 2;
  }
  const env = loadEnv();
  const config = loadTenantConfig(process.env.CONFIG_DIR ?? 'config', reservedNames(env));
  if (!config.rules.metrics) {
    console.error('rules.json has no "metrics" block, so there is no report to print.');
    return 1;
  }
  const report = await buildReport(await open(env, config), options, now);
  console.log(formatReport(report).join('\n'));
  const failed = [report.paid, report.before?.paid].find(paid => paid?.source === 'failed');
  if (failed?.source === 'failed') {
    console.error(`purchases unavailable: ${failed.reason}`);
    return 1;
  }
  return 0;
}

async function openReport(env: Env, config: TenantConfig): Promise<ReportDeps> {
  const contacts = manychatClientFor(env);
  return {
    db: await openDatabase(env),
    tenantId: env.TENANT_ID,
    config,
    contacts,
    purchases: purchaseLookupFor(env, contacts),
  };
}
