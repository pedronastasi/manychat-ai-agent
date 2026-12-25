import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The case files of a suite, in the order they run: `cases.jsonl`, then
 * `cases/*.jsonl` by name. Either may be absent. A folder of their own keeps
 * them apart from the suite's other `.jsonl` files: its conversations and its
 * calibration sets (specs/009 § A suite may be split into files).
 */
export function caseFiles(dir: string): string[] {
  const single = join(dir, 'cases.jsonl');
  const folder = join(dir, 'cases');
  const split = existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name.endsWith('.jsonl'))
        .map(entry => entry.name)
        .sort()
        .map(name => join(folder, name))
    : [];
  return [...(existsSync(single) ? [single] : []), ...split];
}
