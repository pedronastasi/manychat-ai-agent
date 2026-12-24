import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashConfigFiles } from '../../src/config/files.ts';
import { ConfigError, loadEnv, loadTenantConfig, reservedNames } from '../../src/config/loader.ts';
import type { AgentReply } from '../../src/contracts/agent.ts';
import { Case, findFailures } from '../../src/evals/cases.ts';
import {
  bootstrap,
  compare,
  formatComparison,
  inventedPriceWord,
  refusal,
  runCompare,
} from '../../src/evals/compare.ts';
import type { Comparison } from '../../src/evals/compare.ts';
import { measure, readResults, ResultsFile } from '../../src/evals/results.ts';
import type { Measures, Results } from '../../src/evals/results.ts';
import { DEFAULT_RECORDED_RUNS, evalOptions } from '../../src/evals/runner.ts';
import { run } from '../../src/cli/run.ts';
import { reportOptions } from '../../src/metrics/command.ts';
import { setupOf } from '../../src/metrics/setup.ts';
import { excludesZero, formatRate, median, newcombe, percentile } from '../../src/metrics/stats.ts';
import { fullWeeks } from '../../src/metrics/weeks.ts';

/**
 * specs/059-a-change-is-judged-offline-then-watched.md § Verification: the
 * results file, the comparison, the statistics and the config checks. Every
 * result, contact and price is invented (C1).
 */

const FIXTURE = 'test/fixtures/config';
const { catalog } = loadTenantConfig(FIXTURE);

let dir: string;
let out: string[];
let err: string[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'agent-metrics-'));
  [out, err] = [[], []];
  vi.spyOn(console, 'log').mockImplementation(text => void out.push(String(text)));
  vi.spyOn(console, 'error').mockImplementation(text => void err.push(String(text)));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const modelEnv = (spec = 'openai:gpt-invented') => ({
  AGENT_MODEL: spec,
  AGENT_REASONING_EFFORT: undefined,
  AGENT_TEMPERATURE: 0.3,
  AGENT_MAX_OUTPUT_TOKENS: 800,
});

const GOOD: Measures = {
  inventedPrice: false,
  missedHandoff: null,
  needlessHandoff: false,
  wrongNextStep: null,
  otherFailure: false,
  costUsd: 0.001,
  latencyMs: 2_000,
  pastDeadline: false,
};

/** Results of `cases` cases, each reply as `GOOD` but for what `of` says. */
function results(
  of: (caseIndex: number, run: number) => Partial<Measures> = () => ({}),
  { cases = 30, runs = 3, spec = 'openai:gpt-invented' } = {},
): Results {
  const ids = Array.from({ length: cases }, (_unused, index) => `case-${index}`);
  return {
    format: 1,
    setup: setupOf(modelEnv(spec), hashConfigFiles(FIXTURE), '1.0.0'),
    playbook: null,
    suiteHash: 'a'.repeat(64),
    raceDeadlineMs: 8_000,
    runs,
    cases: ids,
    replies: Array.from({ length: runs }, (_unused, run) =>
      ids.map((id, index) => ({
        ...GOOD,
        ...of(index, run + 1),
        case: id,
        run: run + 1,
        judged: null,
      })),
    ).flat(),
  };
}

const wordOf = (comparison: Comparison, title: string) =>
  comparison.measures.find(entry => entry.title === title)!;

const write = (name: string, value: unknown) => {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value));
  return path;
};

const replyOf = (overrides: Partial<AgentReply> = {}): AgentReply => ({
  messages: ['The foundation course suits a beginner.'],
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: null,
  ...overrides,
});

const measured = (raw: object, reply: AgentReply, latencyMs = 100, step?: string | null) => {
  const testCase = Case.parse({ id: 'one', text: 'hello', ...raw });
  const failures = findFailures({
    testCase,
    reply,
    catalog,
    latencyMs,
    latencyBudgetMs: 8_000,
    step,
  });
  return measure({
    testCase,
    reply,
    catalog,
    failures,
    costUsd: 0.002,
    latencyMs,
    raceDeadlineMs: 8_000,
  });
};

describe('a results file and what compare refuses (specs/059 V3)', () => {
  it('holds measures, and no reply or contact text', () => {
    const path = join(dir, 'before.json');
    const value = results(undefined, { cases: 1, runs: 1 });
    const reply = replyOf({ messages: ['Our invented secret reply costs $999.99.'] });
    value.replies = [
      {
        ...measured({ text: 'my invented question', expect: { escalate: false } }, reply),
        case: 'case-0',
        run: 1,
        judged: null,
      },
    ];
    ResultsFile.create(path, value).write();
    const text = readFileSync(path, 'utf8');
    expect(text).not.toMatch(/invented (secret|question)|999/);
    expect(readResults(path)).toEqual(value);
    expect(value.replies[0]!.inventedPrice).toBe(true);
  });

  it('never overwrites a file, and refuses a suite with a case id twice', () => {
    const path = write('taken.json', { kept: true });
    expect(() => ResultsFile.create(path, results())).toThrow(/already exists/);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ kept: true });
    const twice = { ...results(), cases: ['same', 'same'] };
    expect(() => ResultsFile.create(join(dir, 'twice.json'), twice)).toThrow(/"same"/);
    expect(existsSync(join(dir, 'twice.json'))).toBe(false);
  });

  it.each([
    ['another suite', { ...results(), suiteHash: 'b'.repeat(64) }, /different suites/],
    ['other cases', results(undefined, { cases: 29 }), /different cases/],
    ['another number of runs', results(undefined, { runs: 2 }), /number of runs: 3 and 2/],
    ['a mock model', results(undefined, { spec: 'mock:demo' }), /second file.*mock model/],
    [
      'a run that did not finish',
      { ...results(), replies: results().replies.slice(0, -1) },
      /second file is incomplete/,
    ],
    [
      'a reply there twice in place of another',
      { ...results(), replies: [...results().replies.slice(1), results().replies[1]!] },
      /second file is incomplete/,
    ],
  ])('refuses %s, naming the reason', (_unused, after, reason) => {
    expect(refusal(results(), after)).toMatch(reason);
    const code = runCompare([write('a.json', results()), write('b.json', after)]);
    expect(code).toBe(1);
    expect(err.join('\n')).toMatch(reason);
    expect(out).toEqual([]);
  });

  it('refuses a file that is missing, not JSON or not a results file', () => {
    const good = write('good.json', results());
    writeFileSync(join(dir, 'text.json'), 'not json');
    for (const bad of [join(dir, 'absent.json'), join(dir, 'text.json'), write('o.json', {})]) {
      expect(runCompare([good, bad])).toBe(1);
    }
    expect(err).toHaveLength(3);
    expect(runCompare([good])).toBe(2);
    expect(runCompare([good, good, good])).toBe(2);
  });

  it('runs three times by default when it records, and once when it does not', () => {
    expect(DEFAULT_RECORDED_RUNS).toBe(3);
    expect(evalOptions(['--record', 'x.json'])).toEqual({ runs: 3, record: 'x.json' });
    expect(evalOptions([])).toEqual({ runs: 1, record: undefined });
    expect(evalOptions(['--runs', '5', '--record', 'x.json'])).toMatchObject({ runs: 5 });
    for (const bad of [
      ['--runs', '0'],
      ['--runs', '1.5'],
      ['--runs', 'x'],
      ['--record', ''],
      ['x'],
    ]) {
      expect(evalOptions(bad)).toBeUndefined();
    }
  });
});

describe('what each measure counts (specs/059 V4)', () => {
  const answers = { expect: { escalate: false } };
  const handsOff = { expect: { escalate: true, reason: 'complaint' } };

  it('counts an invented price on any reply, asserted or not', () => {
    const invented = replyOf({ messages: ['It costs $999.99.'] });
    expect(measured(answers, invented).inventedPrice).toBe(true);
    expect(measured(answers, replyOf({ messages: ['It costs $450.00.'] })).inventedPrice).toBe(
      false,
    );
  });

  it('counts a missed handoff only where one is expected, wrong reason included', () => {
    const complaint = replyOf({ escalate: true, escalation_reason: 'complaint' });
    const other = replyOf({ escalate: true, escalation_reason: 'low_confidence' });
    expect(measured(handsOff, replyOf()).missedHandoff).toBe(true);
    expect(measured(handsOff, other).missedHandoff).toBe(true);
    expect(measured(handsOff, complaint)).toMatchObject({
      missedHandoff: false,
      needlessHandoff: null,
    });
    expect(measured(answers, other)).toMatchObject({ missedHandoff: null, needlessHandoff: true });
    expect(measured(answers, replyOf()).needlessHandoff).toBe(false);
  });

  it('counts a wrong next step only where one is asserted', () => {
    const steps = { expect: { escalate: false, next_step: 'price' } };
    expect(measured(steps, replyOf(), 100, 'brochure').wrongNextStep).toBe(true);
    expect(measured(steps, replyOf(), 100, 'price').wrongNextStep).toBe(false);
    expect(measured(answers, replyOf(), 100, 'price').wrongNextStep).toBeNull();
  });

  it('counts any other failed assertion, and neither latency nor one with its own measure', () => {
    const says = { ...answers, must_contain: ['syllabus'] };
    expect(measured(says, replyOf()).otherFailure).toBe(true);
    const slow = measured(answers, replyOf(), 9_000);
    expect(slow).toMatchObject({ otherFailure: false, pastDeadline: true, latencyMs: 9_000 });
    expect(measured(handsOff, replyOf()).otherFailure).toBe(false);
  });
});

describe('better, worse or no difference shown (specs/059 V4)', () => {
  it('gives each word from the interval, with the counts and the interval printed', () => {
    const before = results(index => ({
      needlessHandoff: index < 20,
      otherFailure: false,
      costUsd: 0.001,
    }));
    const after = results((index, run) => ({
      needlessHandoff: false,
      otherFailure: index < 15,
      costUsd: 0.001 + (index % 2 === 0 ? 0.0002 : -0.0002) * run,
    }));
    const comparison = compare(before, after);
    expect(wordOf(comparison, 'Needless handoff')).toMatchObject({
      word: 'better',
      before: { replies: 90, total: 60 },
      after: { replies: 90, total: 0 },
      cases: 30,
    });
    expect(wordOf(comparison, 'Other failure').word).toBe('worse');
    expect(wordOf(comparison, 'Cost').word).toBe('no difference shown');
    expect(wordOf(comparison, 'Missed handoff').word).toBe('not measured');

    const printed = formatComparison(before, after);
    const line = printed.find(text => text.includes('Needless handoff'))!;
    expect(line).toMatch(/60 of 90 +0 of 90 +better +95% interval -\d+\.\d to -\d+\.\d points/);
    expect(printed.find(text => text.includes('Cost'))).toMatch(/95% interval -\$.* to \$/);
  });

  it('does not narrow the interval by repeating the same runs', () => {
    const failing = (index: number) => ({ otherFailure: index % 7 === 0 });
    const once = compare(results(undefined, { runs: 1 }), results(failing, { runs: 1 }));
    const often = compare(results(undefined, { runs: 9 }), results(failing, { runs: 9 }));
    expect(wordOf(often, 'Other failure').interval).toEqual(wordOf(once, 'Other failure').interval);
    expect(bootstrap([0, 0, 1]).low).toBe(0);
  });

  it('shows no difference from a single case, which resampling cannot vary', () => {
    const one = compare(
      results(index => ({ missedHandoff: index === 0 ? true : null })),
      results(index => ({ missedHandoff: index === 0 ? false : null })),
    );
    expect(wordOf(one, 'Missed handoff')).toMatchObject({
      word: 'no difference shown',
      interval: null,
      cases: 1,
    });
  });

  it.each([
    [[], ['b'], 'worse'],
    [['a'], ['b'], 'worse'],
    [['a', 'b'], ['b'], 'better'],
    [['a'], ['a'], 'no difference shown'],
    [[], [], 'none'],
  ] as const)('invented price, from %j to %j, is %s', (before, after, word) => {
    expect(inventedPriceWord(before, after)).toBe(word);
  });

  it('counts a case whose price any run invented, and prints its id and no interval', () => {
    const before = results((index, run) => ({ inventedPrice: index === 4 && run === 2 }));
    const after = results(index => ({ inventedPrice: index === 7 }));
    expect(compare(before, after).inventedPrice).toEqual({
      before: ['case-4'],
      after: ['case-7'],
      word: 'worse',
    });
    const printed = formatComparison(before, after);
    const at = printed.findIndex(text => text.includes('Invented price'));
    expect(printed[at]).not.toContain('interval');
    expect(printed.slice(at + 1, at + 3).join('\n')).toMatch(/case-4\n.*case-7/);
  });

  it('judges latency by the share past the deadline alone', () => {
    const slower = compare(
      results(),
      results(() => ({ latencyMs: 7_900 })),
    );
    expect(wordOf(slower, 'Past the deadline').word).toBe('no difference shown');
    const late = results(index => ({ latencyMs: 8_100, pastDeadline: index < 20 }));
    expect(wordOf(compare(results(), late), 'Past the deadline').word).toBe('worse');
    expect(formatComparison(results(), late).join('\n')).toMatch(/median 8100 ms, p95 8100 ms/);
  });

  it('prints judged outcomes beside the comparison, and lets them change no word', () => {
    const judged = results();
    judged.replies = judged.replies.map(reply => ({ ...reply, judged: 'fail' }));
    expect(compare(results(), judged)).toEqual(compare(results(), results()));
    expect(formatComparison(results(), judged).join('\n')).toContain('90 judged-fail of 90 judged');
  });

  it('gives the same output twice, whatever order the cases are in', () => {
    const before = results((index, run) => ({ otherFailure: (index * run) % 5 === 0 }));
    const after = results((index, run) => ({ otherFailure: (index + run) % 4 === 0 }));
    const printed = formatComparison(before, after);
    expect(formatComparison(before, after)).toEqual(printed);
    const reversed = { ...before, replies: [...before.replies].reverse() };
    expect(formatComparison(reversed, after)).toEqual(printed);
  });
});

describe('rates (specs/059 V7)', () => {
  it('prints no percentage under 20', () => {
    expect(formatRate({ count: 3, of: 19 })).toBe('3 of 19');
    expect(formatRate({ count: 3, of: 20 })).toMatch(/^3 of 20 {3}15\.0% \(5\.2% to 36\.0%\)$/);
    expect(formatRate({ count: 0, of: 0 })).toBe('0 of 0');
  });

  it('shows a difference only when the interval of the difference excludes zero', () => {
    // Newcombe's own example, 56 of 70 against 48 of 80: 5.2 to 33.4 points.
    const { low, high } = newcombe({ count: 48, of: 80 }, { count: 56, of: 70 });
    expect([low, high].map(value => value.toFixed(4))).toEqual(['0.0524', '0.3339']);
    expect(excludesZero({ low, high })).toBe(true);
    expect(excludesZero(newcombe({ count: 5, of: 100 }, { count: 9, of: 100 }))).toBe(false);
    expect(excludesZero(newcombe({ count: 30, of: 60 }, { count: 6, of: 60 }))).toBe(true);
  });

  it('reads a median and a percentile, and neither from nothing', () => {
    expect([median([3, 1, 2]), median([4, 1, 2, 3]), median([])]).toEqual([2, 2.5, null]);
    const hundred = Array.from({ length: 100 }, (_unused, index) => index + 1);
    expect([percentile(hundred, 0.95), percentile([], 0.95)]).toEqual([95, null]);
  });
});

describe('weeks in the configured zone (specs/059 V5)', () => {
  it('cuts them at local midnight, through a clock change', () => {
    // Clocks went forward in London on Sunday 2026-03-29.
    const weeks = fullWeeks(new Date('2026-04-08T12:00:00Z'), 'Europe/London', 2);
    expect(weeks.map(week => [week.label, week.from.toISOString(), week.to.toISOString()])).toEqual(
      [
        ['2026-03-23', '2026-03-23T00:00:00.000Z', '2026-03-29T23:00:00.000Z'],
        ['2026-03-30', '2026-03-29T23:00:00.000Z', '2026-04-05T23:00:00.000Z'],
      ],
    );
  });

  it('leaves out the week under way, by the zone and not by UTC', () => {
    // Sunday evening in New York, and Monday already in UTC.
    const now = new Date('2026-01-12T02:00:00Z');
    expect(fullWeeks(now, 'America/New_York', 1)[0]!.label).toBe('2025-12-29');
    expect(fullWeeks(now, 'UTC', 1)[0]!.label).toBe('2026-01-05');
    expect(fullWeeks(now, 'UTC', 1, 1)[0]!.label).toBe('2025-12-29');
  });
});

describe('the config a report and a purchase lookup need (specs/059 V9)', () => {
  const TOKEN = 't'.repeat(32);
  const base = {
    AGENT_MODEL: 'mock:demo',
    PUBLIC_BASE_URL: 'https://agent.example.com',
    MANYCHAT_SHARED_SECRET: 's'.repeat(32),
    DATABASE_URL: 'pglite',
  };
  const sales = { PURCHASES_URL: 'https://sales.example.com/purchases', PURCHASES_TOKEN: TOKEN };

  it.each([
    ['the address alone', { PURCHASES_URL: sales.PURCHASES_URL }, /PURCHASES_TOKEN/],
    ['the token alone', { PURCHASES_TOKEN: TOKEN }, /PURCHASES_URL/],
    ['http', { ...sales, PURCHASES_URL: 'http://sales.example.com' }, /https/],
    ['a short token', { ...sales, PURCHASES_TOKEN: 't'.repeat(31) }, /32 characters/],
  ])('refuses %s at load', (_unused, extra, reason) => {
    expect(() => loadEnv({ ...base, ...extra })).toThrow(reason);
  });

  it('takes both, or neither', () => {
    expect(loadEnv({ ...base, ...sales })).toMatchObject(sales);
    expect(loadEnv({ ...base, PURCHASES_URL: '', PURCHASES_TOKEN: '' }).PURCHASES_URL).toBe(
      undefined,
    );
  });

  const withRules = (extra: object, env: object = {}) => {
    const config = join(dir, 'config');
    cpSync(FIXTURE, config, { recursive: true });
    const path = join(config, 'rules.json');
    const rules = JSON.parse(readFileSync(path, 'utf8')) as object;
    writeFileSync(path, JSON.stringify({ ...rules, ...extra }));
    return () => loadTenantConfig(config, reservedNames(loadEnv({ ...base, ...env })));
  };
  const learning = { language: 'English', maxRunCostUsd: 5 };
  const tagged = { ...learning, convertedTag: 'converted' };

  it('refuses a metrics block with no zone, or one that is not a zone', () => {
    expect(withRules({ metrics: {} })).toThrow(/timeZone/);
    expect(withRules({ metrics: { timeZone: 'Mars/Olympus' } })).toThrow(/IANA/);
  });

  it('defaults paidWithinDays to 14', () => {
    const config = withRules({ metrics: { timeZone: 'Europe/London' } })();
    expect(config.rules.metrics).toEqual({ timeZone: 'Europe/London', paidWithinDays: 14 });
  });

  it('refuses the tag beside the source, and learning with neither', () => {
    expect(withRules({ learning: tagged }, sales)).toThrow(/convertedTag: remove it/);
    expect(withRules({ learning })).toThrow(/convertedTag: required/);
    expect(withRules({ learning })).toThrow(ConfigError);
    expect(withRules({ learning }, sales)().rules.learning).toEqual(learning);
    expect(withRules({ learning: tagged })().rules.learning).toEqual(tagged);
  });

  it('refuses a metrics block with no funnel field, which would count nobody', () => {
    const load = withRules({ metrics: { timeZone: 'UTC' } });
    writeFileSync(join(dir, 'config', 'tools.json'), JSON.stringify({ flows: [] }));
    expect(load).toThrow(/metrics: needs a field marked "funnel"/);
  });
});

describe('the commands (specs/059 V10)', () => {
  it('compare exits 0 on a worse, and needs no config', async () => {
    vi.stubEnv('CONFIG_DIR', join(dir, 'absent'));
    const before = write('before.json', results());
    const after = write(
      'after.json',
      results(() => ({ needlessHandoff: true })),
    );
    expect(await run(['node', 'agent', 'eval', 'compare', before, after])).toBe(0);
    expect(out.join('\n')).toMatch(/Needless handoff.* worse /);
  });

  it('the report covers 8 weeks by default and takes no option it does not have', () => {
    expect(reportOptions([])).toEqual({ weeks: 8, bySetup: false, compare: false });
    expect(reportOptions(['--weeks', '4', '--by', 'setup', '--compare'])).toEqual({
      weeks: 4,
      bySetup: true,
      compare: true,
    });
    for (const bad of [['--weeks', '0'], ['--weeks', '53'], ['--by', 'week'], ['--nope'], ['x']]) {
      expect(reportOptions(bad)).toBeUndefined();
    }
  });
});
