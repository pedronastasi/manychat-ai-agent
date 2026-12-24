import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ConfigFileHashes } from '../config/files.ts';
import type { Env } from '../contracts/config.ts';
import type { Database } from '../db/client.ts';
import { setups } from '../db/schema.ts';

/** The model a turn ran on and how it was asked, with no credential in it. */
export interface SetupModel {
  spec: string;
  reasoningEffort: string | null;
  temperature: number;
  maxOutputTokens: number;
}

/** What produced a turn: the agent, the model and the tenant's files (specs/059). */
export interface Setup {
  /** A hash of the other fields. */
  id: string;
  agentVersion: string;
  model: SetupModel;
  files: ConfigFileHashes;
}

/** The installed agent's version, from its own package.json. */
export function agentVersion(): string {
  try {
    const file = new URL('../../package.json', import.meta.url);
    return (JSON.parse(readFileSync(file, 'utf8')) as { version?: string }).version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

type ModelEnv = Pick<
  Env,
  'AGENT_MODEL' | 'AGENT_REASONING_EFFORT' | 'AGENT_TEMPERATURE' | 'AGENT_MAX_OUTPUT_TOKENS'
>;

export function setupOf(env: ModelEnv, files: ConfigFileHashes, version = agentVersion()): Setup {
  const fields = {
    agentVersion: version,
    model: {
      spec: env.AGENT_MODEL,
      reasoningEffort: env.AGENT_REASONING_EFFORT ?? null,
      temperature: env.AGENT_TEMPERATURE,
      maxOutputTokens: env.AGENT_MAX_OUTPUT_TOKENS,
    },
    files,
  };
  // Every key is written above or by `hashConfigFiles`, always in one order.
  const id = createHash('sha256').update(JSON.stringify(fields)).digest('hex');
  return { id, ...fields };
}

/** How long a setup whose row could not be written waits to be tried again. */
export const SETUP_RETRY_MS = 60_000;

export interface SetupsOptions {
  db: Database;
  env: ModelEnv & Pick<Env, 'TENANT_ID'>;
  /** The hashes of the config in force, a new object after each reload. */
  files: () => ConfigFileHashes;
  logger: { warn: (fields: object, message: string) => void };
  /** The agent's version; read from package.json when absent. */
  version?: string;
}

/**
 * The setup in force, which every agent turn records (specs/059 § Every turn
 * records the setup it ran with). Reading it touches no database; its row is
 * written at boot and at reload, never on the inbound path (C7).
 */
export class Setups {
  private readonly opts: SetupsOptions;
  private readonly version: string;
  private held: { files: ConfigFileHashes; setup: Setup } | undefined;
  /** Rows not written yet, by id: a reload must not lose the one before it. */
  private readonly unsaved = new Map<string, Setup>();
  private retry: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(opts: SetupsOptions) {
    this.opts = opts;
    this.version = opts.version ?? agentVersion();
  }

  current(): Setup {
    const files = this.opts.files();
    if (this.held?.files !== files) {
      this.held = { files, setup: setupOf(this.opts.env, files, this.version) };
    }
    return this.held.setup;
  }

  /** Writes the row of the setup in force. Never throws: a failure is retried. */
  async save(): Promise<void> {
    const setup = this.current();
    this.unsaved.set(setup.id, setup);
    await this.flush();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.retry);
  }

  private async flush(): Promise<void> {
    clearTimeout(this.retry);
    try {
      for (const [id, setup] of this.unsaved) {
        await this.opts.db
          .insert(setups)
          .values({ tenantId: this.opts.env.TENANT_ID, ...setup })
          .onConflictDoNothing();
        this.unsaved.delete(id);
      }
    } catch (error) {
      this.opts.logger.warn(
        { error: error instanceof Error ? error.name : 'unknown' },
        'setup not recorded; it will be tried again',
      );
      if (this.stopped) return;
      // A save that failed at the same time may have armed one already.
      clearTimeout(this.retry);
      this.retry = setTimeout(() => void this.flush(), SETUP_RETRY_MS);
      this.retry.unref();
    }
  }
}
