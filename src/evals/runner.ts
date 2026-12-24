import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { fixtureEval, Tracing } from '../observability/tracing.ts';
import { loadEnv, loadTenantConfig, reservedNames } from '../config/loader.ts';
import type { Env } from '../contracts/config.ts';
import { createRunner } from '../agent/select-runner.ts';
import { loadPlugins } from '../plugins/loader.ts';
import { PluginReads } from '../plugins/reads.ts';
import type { HostLogger } from '../plugins/plugins.ts';
import { ActionStage, describeAction } from '../agent/tools.ts';
import {
  caseContact,
  classify,
  evalDir,
  findFailures,
  loadCaseFiles,
  reviewCriteria,
  selectCases,
  suiteHash,
} from './cases.ts';
import {
  calibrate,
  judgeCase,
  Judge,
  loadCalibration,
  readReturnedData,
  sameModelWarning,
} from './judge.ts';
import { JUDGE_SETTINGS } from './judge.ts';
import type { Grade, GroupCalibration } from './judge.ts';
import { resolveChatModelOnUse } from '../agent/registry.ts';
import { isRealModel, NO_PLAYBOOK } from '../learning/gate.ts';
import type { ActivePlaybook } from '../learning/playbook.ts';
import type { Selection, Status } from './cases.ts';
import { measure, ResultsFile } from './results.ts';
import type { Results } from './results.ts';
import { hashConfigFiles } from '../config/files.ts';
import { setupOf } from '../metrics/setup.ts';

interface Outcome {
  id: string;
  status: Status;
  failures: string[];
  latencyMs: number;
  costUsd: number;
}

/** When a nudge case's contact went quiet (specs/025). Invented, and fixed. */
const NUDGE_SINCE = new Date('2026-01-15T10:00:00Z');

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

const MARKS: Record<Status, string> = {
  passed: `${GREEN}pass${RESET}`,
  failed: `${RED}FAIL${RESET}`,
  'judged-fail': `${RED}JUDGED FAIL${RESET}`,
  'judged-pass': `${GREEN}judged pass${RESET}`,
  reviewed: `${YELLOW}read${RESET}`,
};

/** A criterion's verdict as printed under its case. */
function describeGrade(criterion: string, grade: Grade): string {
  if (grade.outcome === 'ungraded') return `${YELLOW}${criterion}: ungraded${RESET}`;
  const colour = grade.outcome === 'fail' ? RED : GREEN;
  const split = grade.split ? ' (split)' : '';
  const evidence = grade.outcome === 'fail' && grade.evidence ? ` "${grade.evidence}"` : '';
  return `${colour}${criterion}: ${grade.outcome}${split}${RESET} ${DIM}${grade.reason ?? ''}${evidence}${RESET}`;
}

/** The subscriber a plugin read is given in a suite: no contact's. */
const EVAL_SUBSCRIBER = 'eval';

/** A plugin read's failure is the case's to show, not a log line's. */
const SILENT: HostLogger = { info: () => {}, warn: () => {}, error: () => {} };

/** How many times each case runs when a run is recorded: the count of specs/055. */
export const DEFAULT_RECORDED_RUNS = 3;

export interface EvalOptions {
  /** How many times the whole suite runs. */
  runs: number;
  /** Where the results are written, for `agent eval compare` (specs/059). */
  record?: string | undefined;
  /** The part of the suite to run; the whole suite when absent (specs/009). */
  only?: Selection | undefined;
}

const USAGE =
  'Usage: agent eval [--runs <n>] [--record <file> | [--file <name>]... [--case <text>]...]';

/** The command's options, or undefined when they are not ones it has. */
export function evalOptions(args: readonly string[]): EvalOptions | undefined {
  try {
    const { values } = parseArgs({
      args: [...args],
      options: {
        runs: { type: 'string' },
        record: { type: 'string' },
        file: { type: 'string', multiple: true },
        case: { type: 'string', multiple: true },
      },
    });
    const { runs, record, file: files = [], case: ids = [] } = values;
    if (record === '' || files.includes('') || ids.includes('')) return undefined;
    const only = files.length + ids.length > 0 ? { files, cases: ids } : undefined;
    // A results file stands for the suite its hash names, not a part of it.
    if (record !== undefined && only) return undefined;
    const count =
      runs === undefined ? (record === undefined ? 1 : DEFAULT_RECORDED_RUNS) : Number(runs);
    if (!Number.isInteger(count) || count < 1) return undefined;
    return { runs: count, record, only };
  } catch {
    return undefined;
  }
}

export async function runEval(args: readonly string[] = []): Promise<void> {
  const options = evalOptions(args);
  if (!options) {
    console.error(USAGE);
    process.exit(2);
  }
  const env = loadEnv();
  const configDir = process.env.CONFIG_DIR ?? 'config';
  const suiteDir = evalDir();

  const files = hashConfigFiles(configDir);
  const tenant = loadTenantConfig(configDir, reservedNames(env));
  // Offered as in production, so a suite can assert a plugin tool is chosen.
  // Nothing staged here is performed (specs/036).
  const plugins = await loadPlugins(configDir);
  const suite = loadCaseFiles(suiteDir);
  const suiteSize = suite.reduce((total, file) => total + file.cases.length, 0);
  const cases = options.only ? selectCases(suite, options.only) : suite.flatMap(file => file.cases);

  // A playbook version rendered into the prompt, to be evaluated before it
  // goes live (specs/031 § A version goes live only after a real-model eval).
  const playbook = await playbookFor(env, tenant.rules.learning !== undefined);

  // Defaults to the race deadline, so a suite that sets nothing behaves as
  // before. A tenant evaluating a reasoning model raises this rather than
  // RACE_DEADLINE_MS, which the live request path depends on.
  const latencyBudgetMs = Number(process.env.EVAL_MAX_LATENCY_MS ?? env.RACE_DEADLINE_MS);

  // Opened before the first model call, so a path that cannot be written, or a
  // file that would be lost, costs nothing (specs/059).
  const results: Results | undefined =
    options.record === undefined
      ? undefined
      : {
          format: 1,
          setup: setupOf(env, files),
          playbook: playbook?.contentHash ?? null,
          suiteHash: suiteHash(suiteDir),
          raceDeadlineMs: env.RACE_DEADLINE_MS,
          runs: options.runs,
          cases: cases.map(testCase => testCase.id),
          replies: [],
        };
  const recording =
    results && options.record !== undefined
      ? ResultsFile.create(options.record, results)
      : undefined;

  // Text only on the fixture tenant and the golden set, by resolved path
  // (specs/052 § Eval runs on the fixture tenant are the only traces with text).
  const tracing = Tracing.fromEnv(
    env,
    { warn: (fields, message) => console.warn(message, fields) },
    { fullText: fixtureEval(configDir, suiteDir) },
  );

  const runner = createRunner({
    modelSpec: env.AGENT_MODEL,
    config: () => tenant,
    maxOutputTokens: env.AGENT_MAX_OUTPUT_TOKENS,
    temperature: env.AGENT_TEMPERATURE,
    reasoningEffort: env.AGENT_REASONING_EFFORT,
    plugins,
    playbook: { current: () => playbook },
  });

  // The judge, when one is named: calibrated first on every run, and only the
  // groups that pass calibration grade anything (specs/016).
  const judgeSpec = env.EVAL_JUDGE_MODEL;
  const judge = judgeSpec
    ? new Judge({
        model: resolveChatModelOnUse(judgeSpec, JUDGE_SETTINGS, 'EVAL_JUDGE_MODEL'),
        modelSpec: judgeSpec,
      })
    : undefined;
  let groups: Map<string, GroupCalibration> | undefined;

  const playbookLabel = playbook ? `   playbook: ${playbook.id}` : '';
  const size = options.only ? `${cases.length} of ${suiteSize}` : String(suiteSize);
  // codeql[js/clear-text-logging]: a provider:model name, not a secret.
  console.log(
    `\n  model: ${env.AGENT_MODEL}   suite: ${suiteDir}   cases: ${size}${playbookLabel}\n`,
  );

  if (judge) {
    // A model grading its own output tends to favour it: flagged, not refused,
    // so a tenant with one provider key can still judge (specs/016).
    const warning = sameModelWarning(judge.modelSpec, env.AGENT_MODEL);
    if (warning) console.log(`  ${YELLOW}warning: ${warning}${RESET}\n`);
    groups = await calibrate(judge, loadCalibration(suiteDir), runner.systemPrompt());
    // codeql[js/clear-text-logging]: a provider:model name, not a secret.
    console.log(`  judge: ${judge.modelSpec}   calibration:`);
    for (const group of groups.values()) {
      const state = group.calibrated
        ? `${GREEN}calibrated${RESET}`
        : `${YELLOW}uncalibrated (${group.refused ?? ''})${RESET}`;
      console.log(
        `    ${group.group.padEnd(22)} ${group.items} items   agreement ${group.agreement.toFixed(2)}   ${state}`,
      );
    }
    console.log('');
  }

  let ungraded = 0;
  const outcomes: Outcome[] = [];
  const runs: Record<string, Status>[] = [];
  for (let run = 1; run <= options.runs; run += 1) {
    if (options.runs > 1) console.log(`  run ${run} of ${options.runs}\n`);
    const runStart = outcomes.length;
    for (const testCase of cases) {
      // Nothing staged here is performed: the suite reads the choice, and no
      // ManyChat account is involved (specs/012).
      const stage = new ActionStage();
      const pluginReads = plugins.hasReadTools
        ? new PluginReads({ subscriberId: EVAL_SUBSCRIBER, logger: SILENT })
        : undefined;
      const result = await runner.run({
        // A case has no conversation row: its trace is named by a random ID.
        trace: tracing?.turn({ conversation: randomUUID(), kind: 'inbound' }),
        text: testCase.text,
        history: testCase.history,
        stage,
        contact: caseContact(testCase),
        // A fixed time, so the trigger note is the same on every run.
        nudge: testCase.nudge ? { since: NUDGE_SINCE } : undefined,
        // Read as in production, so a suite can assert an answer grounded in
        // a plugin read, or one given without it (specs/039).
        pluginReads,
      });
      const actions = result.toolsOffered ? stage.staged.map(describeAction) : null;
      // A flow the server staged is marked, so the run still shows what the model
      // did; the assertion reads it like any other (specs/056).
      const shown = stage.staged.map(action =>
        action.tool === 'send_flow' && action.origin
          ? `${describeAction(action)} (server: ${action.origin})`
          : describeAction(action),
      );
      const found = findFailures({
        testCase,
        reply: result.reply,
        catalog: tenant.catalog,
        latencyMs: result.latencyMs,
        latencyBudgetMs,
        actions,
        step: result.step,
        interventions: result.interventions,
      });
      const failures = found.map(failure => failure.message);

      // The judge is consulted only once every assertion has held: an asserted
      // failure is already red, and grading it would restate the fact (specs/016).
      const criteria = reviewCriteria(testCase.review);
      const judgement =
        judge && groups
          ? await judgeCase({
              judge,
              groups,
              testCase,
              failures,
              reply: result.reply.messages,
              agentPrompt: runner.systemPrompt(),
              pluginRead: readReturnedData(pluginReads?.records ?? []),
            })
          : undefined;
      const judged = judgement?.judged;
      const grades = judgement?.grades ?? [];
      ungraded += grades.filter(entry => entry.grade.outcome === 'ungraded').length;
      const status = classify(failures, testCase.review, judged);

      outcomes.push({
        id: testCase.id,
        status,
        failures,
        latencyMs: result.latencyMs,
        costUsd: result.usage.costUsd,
      });
      results?.replies.push({
        case: testCase.id,
        run,
        ...measure({
          testCase,
          reply: result.reply,
          catalog: tenant.catalog,
          failures: found,
          costUsd: result.usage.costUsd,
          latencyMs: result.latencyMs,
          raceDeadlineMs: env.RACE_DEADLINE_MS,
        }),
        judged: status === 'judged-pass' ? 'pass' : status === 'judged-fail' ? 'fail' : null,
      });

      console.log(
        `  ${MARKS[status]}  ${testCase.id.padEnd(28)} ${DIM}${result.latencyMs}ms${RESET}`,
      );
      for (const failure of failures) console.log(`        ${RED}${failure}${RESET}`);
      if (result.interventions.length > 0)
        console.log(`        ${DIM}interventions: ${result.interventions.join(', ')}${RESET}`);
      if (actions !== null && actions.length > 0)
        console.log(`        ${DIM}actions: ${shown.join(', ')}${RESET}`);
      if (result.step !== undefined)
        console.log(`        ${DIM}next step: ${result.step ?? 'none'}${RESET}`);
      // The criterion is printed next to the reply so the person already reading
      // the output is told what to look for, rather than left to notice drift.
      if (judged) {
        for (const { criterion, grade } of grades) {
          console.log(`        ${describeGrade(criterion, grade)}`);
        }
      } else {
        for (const criterion of criteria)
          console.log(`        ${YELLOW}review: ${criterion}${RESET}`);
      }
      // Replies are printed so a human reads them; a green suite whose tone has
      // drifted is still a failure, and only a person can see that.
      for (const text of result.reply.messages) console.log(`        ${DIM}${text}${RESET}`);
    }
    // After each run, so a stopped one leaves what was paid for. `compare`
    // refuses it as incomplete.
    recording?.write();
    runs.push(
      Object.fromEntries(outcomes.slice(runStart).map(outcome => [outcome.id, outcome.status])),
    );
  }

  const count = (status: Status) => outcomes.filter(outcome => outcome.status === status).length;
  const failed = count('failed');
  const reviewed = count('reviewed');

  const latencies = outcomes
    .map(outcome => outcome.latencyMs)
    .sort((first, second) => first - second);
  const p95 = latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] ?? 0;
  const cost = outcomes.reduce((total, outcome) => total + outcome.costUsd, 0);

  // Three counts, not two: a suite of nothing but `review` cases must not be
  // able to report itself green (specs/009 § Verification). A judged run adds
  // its two statuses, the criteria that went ungraded and the judge's own cost,
  // so a run whose judge was down cannot pass itself off as a judged one
  // (specs/016).
  const judgedFail = count('judged-fail');
  if (judge) {
    const summary =
      `${count('passed')} passed   ${failed} failed   ${judgedFail} judged-fail   ` +
      `${count('judged-pass')} judged-pass   ${reviewed} to review   ${ungraded} ungraded`;
    console.log(
      `\n  ${summary}   p95 ${p95}ms   cost $${cost.toFixed(4)}   judge $${judge.costUsd.toFixed(4)}\n`,
    );
  } else {
    const summary = `${count('passed')} passed   ${failed} failed   ${reviewed} to review`;
    console.log(`\n  ${summary}   p95 ${p95}ms   cost $${cost.toFixed(4)}\n`);
  }
  if (options.only) {
    // `insights activate` reads a record as the whole suite's (specs/031).
    console.log(
      `  ${YELLOW}part of the suite: ${cases.length} of ${suiteSize} cases, no eval record written${RESET}\n`,
    );
  } else {
    await recordEvals(env, {
      playbookHash: playbook?.contentHash ?? NO_PLAYBOOK,
      suiteHash: suiteHash(suiteDir),
      model: env.AGENT_MODEL,
      runs,
    });
  }
  if (options.record !== undefined) {
    console.log(`  results written to ${options.record}, for agent eval compare\n`);
  }
  await tracing?.close();
  process.exit(failed + judgedFail === 0 ? 0 : 1);
}

/** The version `PLAYBOOK_VERSION` names, read from the database; none when it is unset. */
export async function playbookFor(
  env: Env,
  learning: boolean,
): Promise<ActivePlaybook | undefined> {
  const ref = process.env.PLAYBOOK_VERSION;
  if (!ref) return undefined;
  if (!learning) throw new Error('PLAYBOOK_VERSION needs a "learning" block in rules.json');
  const { openDatabase } = await import('../learning/database.ts');
  const { LearningStore } = await import('../learning/store.ts');
  const version = await new LearningStore(await openDatabase(env)).findVersion(env.TENANT_ID, ref);
  if (!version) throw new Error(`PLAYBOOK_VERSION ${ref} names no playbook version`);
  return version;
}

/**
 * Writes an eval record for each run of the suite, in order: the newest is the
 * one `insights:activate` reads (specs/031). Skipped for the mock model, whose
 * pass says nothing about a prompt; a record that cannot be written is reported
 * and changes no exit code.
 */
async function recordEvals(
  env: Env,
  {
    runs,
    ...record
  }: { playbookHash: string; suiteHash: string; model: string; runs: Record<string, Status>[] },
): Promise<void> {
  if (!isRealModel(record.model)) return;
  try {
    const { openDatabase } = await import('../learning/database.ts');
    const { LearningStore } = await import('../learning/store.ts');
    const store = new LearningStore(await openDatabase(env));
    for (const outcomes of runs) await store.recordEval(env.TENANT_ID, { ...record, outcomes });
    console.log(`  ${DIM}eval record written for the suite and playbook above${RESET}\n`);
  } catch (error) {
    console.log(
      `  ${YELLOW}no eval record written: ${error instanceof Error ? error.message : String(error)}${RESET}\n`,
    );
  }
}
