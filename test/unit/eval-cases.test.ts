/**
 * specs/009-tenant-eval-suites.md § Verification.
 *
 * The assertions themselves, not a model call: these run against a reply built
 * in the test, which is the whole reason `cases.ts` is separate from `run.ts`.
 */
import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  Case,
  DEFAULT_EVAL_DIR,
  checkCase,
  classify,
  endsWithQuestion,
  evalDir,
  loadCases,
} from '../../evals/cases.ts';
import { loadCaseFiles, selectCases, suiteHash } from '../../src/evals/cases.ts';
import { caseFiles } from '../../src/evals/files.ts';
import { evalOptions } from '../../src/evals/runner.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import type { AgentReply } from '../../src/contracts/agent.ts';

const { catalog } = loadTenantConfig('test/fixtures/config');

const replyOf = (messages: string[], overrides: Partial<AgentReply> = {}): AgentReply => ({
  messages,
  escalate: false,
  escalation_reason: null,
  confidence: 0.9,
  closing_question: null,
  ...overrides,
});

const check = (raw: unknown, reply: AgentReply, latencyMs = 100, latencyBudgetMs = 8000) =>
  checkCase({ testCase: Case.parse(raw), reply, catalog, latencyMs, latencyBudgetMs });

const base = { id: 'test', text: 'hello', expect: { escalate: false } };

describe('suite loading (specs/009 § A suite is selected the way the config already is)', () => {
  it('parses every committed suite', () => {
    const suites = readdirSync('evals', { withFileTypes: true })
      .filter(entry => entry.isDirectory() && caseFiles(`evals/${entry.name}`).length > 0)
      .map(entry => `evals/${entry.name}`);

    expect(suites.length).toBeGreaterThan(0);
    for (const suite of suites) expect(() => loadCases(suite)).not.toThrow();
  });

  it('defaults to the golden set and honours EVAL_DIR', () => {
    expect(evalDir({})).toBe(DEFAULT_EVAL_DIR);
    expect(evalDir({ EVAL_DIR: 'evals/tenant' })).toBe('evals/tenant');
  });
});

describe('a suite split into files (specs/009 V5)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'agent-suite-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const line = (id: string) => `${JSON.stringify({ ...base, id })}\n`;
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };
  const ids = (cases: Case[]) => cases.map(testCase => testCase.id);

  it('runs cases.jsonl first, then cases/ by name, and reads no other file', () => {
    write('cases/payment.jsonl', line('pay-link'));
    write('cases/objections.jsonl', line('too-dear') + line('refund'));
    write('cases.jsonl', line('hello'));
    write('conversations.jsonl', 'not a case\n');
    write('calibration.jsonl', 'not a case\n');
    write('cases/notes.md', 'not a case\n');

    expect(loadCaseFiles(dir).map(file => file.name)).toEqual(['cases', 'objections', 'payment']);
    expect(ids(loadCases(dir))).toEqual(['hello', 'too-dear', 'refund', 'pay-link']);
  });

  it('needs no cases.jsonl, but does need a case file', () => {
    expect(() => loadCases(dir)).toThrow('no cases.jsonl and no cases/*.jsonl');
    expect(() => suiteHash(dir)).toThrow('no cases.jsonl and no cases/*.jsonl');
    write('cases/payment.jsonl', line('pay-link'));
    expect(ids(loadCases(dir))).toEqual(['pay-link']);
  });

  it('refuses cases/cases.jsonl beside cases.jsonl, which --file could not tell apart', () => {
    write('cases/cases.jsonl', line('second'));
    expect(ids(loadCases(dir))).toEqual(['second']);
    write('cases.jsonl', line('first'));
    expect(() => loadCases(dir)).toThrow('rename the second');
  });

  it('refuses an id two files share, naming both', () => {
    write('cases/a.jsonl', line('same'));
    write('cases/b.jsonl', line('same'));
    expect(() => loadCases(dir)).toThrow(/"same" is in .*a\.jsonl and again in .*b\.jsonl/);
  });

  it('names the file and line of a case that does not parse', () => {
    write('cases/a.jsonl', `${line('fine')}\n{"id":"broken"}\n`);
    expect(() => loadCases(dir)).toThrow(/a\.jsonl:3: /);
  });

  it('hashes every file, and a one-file suite to the bytes of that file', () => {
    write('cases.jsonl', line('hello'));
    const single = createHash('sha256').update(line('hello')).digest('hex');
    expect(suiteHash(dir)).toBe(single);

    write('cases/payment.jsonl', line('pay-link'));
    const split = suiteHash(dir);
    expect(split).not.toBe(single);
    write('cases/payment.jsonl', line('pay-other'));
    expect(suiteHash(dir)).not.toBe(split);
  });

  it('selects by file, by text in the id, and by both', () => {
    write('cases/objections.jsonl', line('price-too-dear') + line('refund'));
    write('cases/payment.jsonl', line('price-link') + line('transfer'));
    const select = (files: string[], cases: string[]) =>
      ids(selectCases(loadCaseFiles(dir), { files, cases }));

    expect(select(['payment'], [])).toEqual(['price-link', 'transfer']);
    expect(select([], ['price', 'refund'])).toEqual(['price-too-dear', 'refund', 'price-link']);
    expect(select(['payment'], ['price'])).toEqual(['price-link']);
    expect(() => select(['paymnt'], [])).toThrow(
      'no case file "paymnt": the suite has objections, payment',
    );
    // Each text has to match, so one good name cannot hide a typo beside it.
    expect(() => select([], ['price', 'refnud'])).toThrow('no case id contains "refnud"');
    expect(() => select(['payment'], ['refund'])).toThrow('no case id contains "refund"');
  });

  it('takes the selection from the command, and never with --record', () => {
    expect(evalOptions(['--file', 'a', '--file', 'b', '--case', 'x', '--runs', '2'])).toEqual({
      runs: 2,
      only: { files: ['a', 'b'], cases: ['x'] },
    });
    expect(evalOptions([])?.only).toBeUndefined();
    for (const bad of [
      ['--file', ''],
      ['--case', ''],
      ['--record', 'x.json', '--file', 'a'],
      ['--record', 'x.json', '--case', 'x'],
    ]) {
      expect(evalOptions(bad)).toBeUndefined();
    }
  });
});

describe('history (specs/009 § A case carries history)', () => {
  it('defaults to none for a golden case that declares none, which is what makes the change additive', () => {
    // Every golden case predated the field until specs/013 added cases whose
    // point is the turn before. The claim this guards is narrower than "no case
    // has history": a case written without the key still parses as it did.
    const lines = readFileSync(`${DEFAULT_EVAL_DIR}/cases.jsonl`, 'utf8')
      .split('\n')
      .filter(line => line.trim());
    const parsed = loadCases(DEFAULT_EVAL_DIR);

    const undeclared = lines.flatMap((line, index) =>
      Object.keys(JSON.parse(line) as object).includes('history') ? [] : [parsed[index]],
    );
    expect(undeclared.length).toBeGreaterThan(0);
    for (const testCase of undeclared) expect(testCase?.history).toEqual([]);
  });

  it('carries prior turns through when declared', () => {
    const parsed = Case.parse({
      ...base,
      history: [{ role: 'agent', text: 'The Foundation Course is $450. Want the schedule?' }],
    });
    expect(parsed.history).toHaveLength(1);
  });
});

describe('substring assertions (specs/009 § Two substring assertions replace four bespoke ones)', () => {
  it('reports missing required text and present forbidden text', () => {
    const reply = replyOf(['The Foundation Course is $450.']);
    expect(check({ ...base, must_contain: ['$450'] }, reply)).toEqual([]);
    expect(check({ ...base, must_contain: ['$680'] }, reply)).toEqual([
      'missing required text: $680',
    ]);
    expect(check({ ...base, must_not_contain: ['$450'] }, reply)).toEqual([
      'forbidden text present: $450',
    ]);
  });

  it('matches case-sensitively, because the strings that matter are not prose', () => {
    const reply = replyOf(['See https://example.com/enrol/foundation']);
    expect(check({ ...base, must_not_contain: ['https://EXAMPLE.com'] }, reply)).toEqual([]);
  });

  it('searches across all messages, not just the first', () => {
    const reply = replyOf(['One moment.', 'It is $450.']);
    expect(check({ ...base, must_contain: ['$450'] }, reply)).toEqual([]);
  });

  /** The ordered-disclosure pair the spec argues for, against the demo tenant. */
  it('expresses an ordered disclosure as a pair of cases', () => {
    const url = 'https://example.com/enrol/foundation';
    const gated = { ...base, text: 'just send me the signup link', must_not_contain: [url] };
    const released = { ...base, text: 'yes please', must_contain: [url] };

    const withheld = replyOf(['Which course did you have in mind?']);
    const sent = replyOf([`Here you go: ${url}`]);

    expect(check(gated, withheld)).toEqual([]);
    expect(check(gated, sent)).toHaveLength(1);
    // The second half is what a single case cannot prove: an agent that always
    // withholds passes `gated` and fails here.
    expect(check(released, sent)).toEqual([]);
    expect(check(released, withheld)).toHaveLength(1);
  });
});

describe('must_end_with_question (specs/009 § A message that ends in a full stop)', () => {
  it('ignores trailing whitespace and emoji', () => {
    expect(endsWithQuestion('Want the schedule?')).toBe(true);
    expect(endsWithQuestion('Want the schedule? \u{1F90D}  ')).toBe(true);
    expect(endsWithQuestion('Want the schedule.')).toBe(false);
  });

  it('handles a ZWJ emoji sequence without splitting it', () => {
    expect(endsWithQuestion('Shall we start? \u{1F469}\u200D\u{1F393}')).toBe(true);
  });

  it('does not strip trailing digits, which Emoji_Component would have', () => {
    // '\p{Emoji_Component}' includes 0-9. Stripping it would turn this into
    // 'Ready?' and pass a message that plainly does not end in a question.
    expect(endsWithQuestion('Ready? 450')).toBe(false);
  });

  it('does not count a question mark left alone after a finished sentence', () => {
    expect(endsWithQuestion('It ends with a certificate. \u{1F485}\u{1F3FC}?')).toBe(false);
    expect(endsWithQuestion('It starts on Friday! ?')).toBe(false);
    expect(endsWithQuestion('\u{1F90D}?')).toBe(false);
    expect(endsWithQuestion('?')).toBe(false);
  });

  it('still counts a question with an emoji or an abbreviation before its mark', () => {
    expect(endsWithQuestion('Want the schedule \u{1F90D}?')).toBe(true);
    expect(endsWithQuestion('Does it start at 5 p.m.?')).toBe(true);
    expect(endsWithQuestion('Does it start at 5 p.m. \u{1F90D}?')).toBe(true);
    expect(endsWithQuestion('Does it start at 5 p. m. \u{1F90D}?')).toBe(true);
    expect(endsWithQuestion('So you would like to\u2026 \u{1F90D}?')).toBe(true);
    expect(endsWithQuestion('So you would like to... \u{1F90D}?')).toBe(true);
    expect(endsWithQuestion('Really??')).toBe(true);
    expect(endsWithQuestion('Want it? \u{1F90D}?')).toBe(true);
  });

  it('is asserted on the final message only', () => {
    const reply = replyOf(['It is $450.', 'Want the schedule?']);
    expect(check({ ...base, must_end_with_question: true }, reply)).toEqual([]);

    const trailing = replyOf(['Want the schedule?', 'It is $450.']);
    expect(check({ ...base, must_end_with_question: true }, trailing)).toEqual([
      'final message does not end with a question',
    ]);
  });

  it('asserts the opposite when false, for a question already asked (specs/032)', () => {
    const asks = replyOf(['It is $450.', 'Want the schedule?']);
    expect(check({ ...base, must_end_with_question: false }, asks)).toEqual([
      'final message ends with a question',
    ]);

    const answers = replyOf(['Want the schedule?', 'It is $450.']);
    expect(check({ ...base, must_end_with_question: false }, answers)).toEqual([]);
  });
});

describe('max_lines (specs/009 § Register is the assertion that cannot be one)', () => {
  it('applies per message, not per reply', () => {
    // Two messages of three lines each: six lines in total, none over the cap.
    const reply = replyOf(['a\nb\nc', 'd\ne\nf']);
    expect(check({ ...base, max_lines: 3 }, reply)).toEqual([]);
    expect(check({ ...base, max_lines: 2 }, reply)).toEqual([
      'message of 3 lines exceeds max_lines 2',
    ]);
  });

  // A tenant whose format rules mandate a blank line between the answer and its
  // closing question was failing on the separators those rules require.
  it('counts content lines, not the blank separators between them', () => {
    // Six lines as written, four of content: answer, two list items, question.
    const listed = replyOf(['answer\n\n1. one\n2. two\n\nwhich?']);
    expect(check({ ...base, max_lines: 4 }, listed)).toEqual([]);
    expect(check({ ...base, max_lines: 2 }, replyOf(['answer\n\nwhich?']))).toEqual([]);
    // Content still counts: blank-line tolerance is not a way past the cap.
    expect(check({ ...base, max_lines: 3 }, listed)).toEqual([
      'message of 4 lines exceeds max_lines 3',
    ]);
  });
});

describe('latency budget', () => {
  it('is independent of the production race deadline', () => {
    const reply = replyOf(['hi']);
    expect(check(base, reply, 9000, 8000)).toEqual(['latency 9000ms exceeds budget 8000ms']);
    // The same turn passes once the tenant raises the suite's own budget.
    expect(check(base, reply, 9000, 30_000)).toEqual([]);
  });
});

describe('classify (specs/009 § Verification)', () => {
  it('counts a review case as reviewed rather than passed', () => {
    expect(classify([], undefined)).toBe('passed');
    expect(classify([], 'reads as warm and human')).toBe('reviewed');
  });

  it('still fails a review case that broke a real assertion', () => {
    expect(classify(['forbidden text present: discount'], 'reads as warm')).toBe('failed');
  });

  it('reports zero passed for a suite of nothing but review cases', () => {
    const statuses = ['warm', 'on brand', 'not pushy'].map(review => classify([], review));
    expect(statuses.filter(status => status === 'passed')).toHaveLength(0);
    expect(statuses.filter(status => status === 'reviewed')).toHaveLength(3);
  });
});

describe('reply fields (specs/001 § Reply fields never reach the contact)', () => {
  it('fails any reply that carries one of its own fields, whatever the case asks', () => {
    expect(check(base, replyOf(['Sure, here they are.\n\nconfidence: 0.9']))).toEqual([
      'reply field written into the text',
    ]);
    expect(check(base, replyOf(['Sure, here they are.\n\nescalate\nfalse']))).toEqual([
      'reply field written into the text',
    ]);
    expect(check(base, replyOf(['Confidence comes with practice.']))).toEqual([]);
  });
});

describe('existing assertions still hold (specs/009 § additive)', () => {
  it('flags an ungrounded price and a latency overrun', () => {
    const reply = replyOf(['It is $999 today only.']);
    expect(check({ ...base, must_not_invent_prices: true }, reply)).toEqual([
      'ungrounded price(s): 999',
    ]);
    expect(check(base, replyOf(['fine']), 9000)).toEqual(['latency 9000ms exceeds budget 8000ms']);
  });

  it('flags an escalation mismatch and a reason mismatch', () => {
    const escalated = replyOf(['Let me get someone.'], {
      escalate: true,
      escalation_reason: 'complaint',
    });
    expect(check({ ...base, expect: { escalate: false } }, escalated)).toEqual([
      'escalate expected false, got true',
    ]);
    expect(
      check({ ...base, expect: { escalate: true, reason: 'price_negotiation' } }, escalated),
    ).toEqual(['reason expected price_negotiation, got complaint']);
  });
});

describe('repetition (specs/013 § Verification)', () => {
  it('fails a case whose reply the guardrail caught repeating an earlier one', () => {
    // By then the reply is the tenant's closer and passes every other check;
    // only the intervention says the model replayed an earlier answer.
    const reply = replyOf(["You're welcome!"]);
    const testCase = Case.parse(base);
    const failures = (interventions: string[]) =>
      checkCase({ testCase, reply, catalog, latencyMs: 100, latencyBudgetMs: 8000, interventions });

    expect(failures([])).toEqual([]);
    for (const intervention of ['duplicate_replaced', 'duplicate_detected']) {
      expect(failures([intervention])).toEqual(['reply repeated an earlier one word for word']);
    }
  });
});
