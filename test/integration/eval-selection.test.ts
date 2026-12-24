/**
 * specs/009-tenant-eval-suites.md § A suite may be split into files, and a run
 * may take part of it. The real `agent eval` command, with the mock model.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const line = (id: string) =>
  `${JSON.stringify({ id, text: 'hello', expect: { escalate: false }, review: 'Read it.' })}\n`;

describe('agent eval --file and --case (specs/009 V5)', () => {
  let suite: string;
  beforeAll(() => {
    suite = mkdtempSync(join(tmpdir(), 'agent-selection-'));
    mkdirSync(join(suite, 'cases'));
    writeFileSync(join(suite, 'cases', 'greeting.jsonl'), line('greet-short') + line('greet-long'));
    writeFileSync(join(suite, 'cases', 'payment.jsonl'), line('pay-link'));
  });
  afterAll(() => {
    rmSync(suite, { recursive: true, force: true });
  });

  const agentEval = (...args: string[]) =>
    spawnSync(
      process.execPath,
      [
        '--experimental-strip-types',
        '--disable-warning=ExperimentalWarning',
        'src/cli.ts',
        'eval',
        ...args,
      ],
      {
        encoding: 'utf8',
        timeout: 60_000,
        env: {
          ...process.env,
          AGENT_MODEL: 'mock:demo',
          PUBLIC_BASE_URL: 'https://agent.example.com',
          MANYCHAT_SHARED_SECRET: 'ci-secret-ci-secret-ci-secret-xx',
          DATABASE_URL: 'pglite',
          CONFIG_DIR: 'test/fixtures/config',
          EVAL_DIR: suite,
          EVAL_JUDGE_MODEL: '',
        },
      },
    );

  it('runs only what was selected, and says it was a part', () => {
    const { stdout, stderr } = agentEval('--file', 'greeting', '--case', 'long');
    expect(stderr).toBe('');
    expect(stdout).toContain('cases: 1 of 3');
    expect(stdout).toContain('greet-long');
    expect(stdout).not.toMatch(/greet-short|pay-link/);
    expect(stdout).toContain('part of the suite: 1 of 3 cases, no eval record written');
  }, 70_000);

  it('runs every file when nothing is selected', () => {
    const { stdout } = agentEval();
    expect(stdout).toMatch(/cases: 3\n/);
    expect(stdout).toMatch(/greet-short[^]*greet-long[^]*pay-link/);
    expect(stdout).not.toContain('part of the suite');
  }, 70_000);

  it('fails before any case runs on a name that selects nothing', () => {
    const { status, stdout, stderr } = agentEval('--file', 'paymnt');
    expect(status).toBe(1);
    expect(stderr).toContain('no case file "paymnt": the suite has greeting, payment');
    expect(stdout).not.toContain('model:');
  }, 70_000);

  it('refuses --record on a part, whose file would stand for the whole suite', () => {
    const { status, stderr } = agentEval('--record', join(suite, 'x.json'), '--case', 'pay');
    expect(status).toBe(2);
    expect(stderr).toContain('Usage: agent eval');
  }, 70_000);
});
