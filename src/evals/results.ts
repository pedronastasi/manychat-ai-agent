/**
 * The results file `agent eval --record` writes and `agent eval compare` reads
 * (specs/059 § Two setups are compared on the same cases). It holds what each
 * reply was measured at, never the reply or a contact's text (C5).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { findUngroundedPrices } from '../agent/guardrails.ts';
import { CONFIG_FILES } from '../config/files.ts';
import type { AgentReply } from '../contracts/agent.ts';
import type { Catalog } from '../contracts/config.ts';
import type { Case, Failure } from './cases.ts';

const Hash = z.string().regex(/^[0-9a-f]{64}$/);

/** Null on a measure the case does not count towards. */
const Measures = z.strictObject({
  inventedPrice: z.boolean(),
  missedHandoff: z.boolean().nullable(),
  needlessHandoff: z.boolean().nullable(),
  wrongNextStep: z.boolean().nullable(),
  otherFailure: z.boolean(),
  costUsd: z.number().nonnegative(),
  latencyMs: z.number().nonnegative(),
  pastDeadline: z.boolean(),
});
export type Measures = z.infer<typeof Measures>;

const ReplyResult = Measures.extend({
  case: z.string(),
  run: z.number().int().positive(),
  /** Printed beside the comparison, never in it (specs/016). Null when nothing was judged. */
  judged: z.enum(['pass', 'fail']).nullable(),
});
export type ReplyResult = z.infer<typeof ReplyResult>;

export const Results = z.strictObject({
  format: z.literal(1),
  setup: z.strictObject({
    id: Hash,
    agentVersion: z.string(),
    model: z.strictObject({
      spec: z.string(),
      reasoningEffort: z.string().nullable(),
      temperature: z.number(),
      maxOutputTokens: z.number(),
    }),
    files: z.record(z.enum(CONFIG_FILES), Hash.nullable()),
  }),
  /** The playbook version's content hash, null for none (specs/031). */
  playbook: z.string().nullable(),
  suiteHash: Hash,
  /** `pastDeadline` is against this setup's own race deadline. */
  raceDeadlineMs: z.number().positive(),
  runs: z.number().int().positive(),
  cases: z.array(z.string()).min(1),
  replies: z.array(ReplyResult),
});
export type Results = z.infer<typeof Results>;

/** What one reply counts as, on every measure of the comparison. */
export function measure(input: {
  testCase: Case;
  reply: AgentReply;
  catalog: Catalog;
  failures: readonly Failure[];
  costUsd: number;
  latencyMs: number;
  raceDeadlineMs: number;
}): Measures {
  const { testCase, reply, failures } = input;
  const failed = (kind: Failure['kind']) => failures.some(failure => failure.kind === kind);
  const expectsHandoff = testCase.expect.escalate;
  return {
    // Every reply, whether or not its case asserts it: a wrong price is one
    // wherever it is written (C6).
    inventedPrice: findUngroundedPrices(reply.messages, input.catalog).length > 0,
    missedHandoff: expectsHandoff ? failed('escalation') : null,
    needlessHandoff: expectsHandoff ? null : reply.escalate,
    wrongNextStep: testCase.expect.next_step === undefined ? null : failed('next_step'),
    otherFailure: failed('other'),
    costUsd: input.costUsd,
    latencyMs: input.latencyMs,
    pastDeadline: input.latencyMs > input.raceDeadlineMs,
  };
}

/** Written as the runs finish, and refused if the path already holds a file. */
export class ResultsFile {
  private readonly path: string;
  private readonly results: Results;

  private constructor(path: string, results: Results) {
    this.path = path;
    this.results = results;
  }

  /** Throws when the file exists: the results in it were paid for. */
  static create(path: string, results: Results): ResultsFile {
    const repeated = results.cases.find((id, index) => results.cases.indexOf(id) !== index);
    if (repeated !== undefined) {
      throw new Error(`--record needs unique case ids, and "${repeated}" is there twice`);
    }
    const file = new ResultsFile(path, results);
    try {
      file.write('wx');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      throw new Error(`${path} already exists; name another file, or delete it first`, {
        cause: error,
      });
    }
    return file;
  }

  write(flag: 'w' | 'wx' = 'w'): void {
    writeFileSync(this.path, `${JSON.stringify(this.results, null, 1)}\n`, { flag });
  }
}

/** Why a file cannot be compared. The message names the file and the reason. */
export class ResultsError extends Error {}

export function readResults(path: string): Results {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new ResultsError(
      error instanceof SyntaxError ? `${path} is not JSON` : `${path} could not be read`,
      { cause: error },
    );
  }
  const parsed = Results.safeParse(raw);
  if (!parsed.success) {
    throw new ResultsError(`${path} is not a complete results file of this version`);
  }
  return parsed.data;
}
