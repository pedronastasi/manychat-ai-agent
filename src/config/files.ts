import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The files of `config/` that decide what a turn does (specs/059). */
export const CONFIG_FILES = [
  'prompt.md',
  'catalog.json',
  'rules.json',
  'tools.json',
  'prompt-overrides.json',
  'plugins.json',
] as const;

/** Each file's SHA-256, null for one that is absent. Never its text (C1). */
export type ConfigFileHashes = Record<(typeof CONFIG_FILES)[number], string | null>;

export function hashConfigFiles(dir: string): ConfigFileHashes {
  const hashes = CONFIG_FILES.map(name => {
    const path = join(dir, name);
    const hash = existsSync(path)
      ? createHash('sha256').update(readFileSync(path)).digest('hex')
      : null;
    return [name, hash] as const;
  });
  return Object.fromEntries(hashes) as ConfigFileHashes;
}
