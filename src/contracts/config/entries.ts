import { z } from 'zod';

/** What every entry of `tools.json` shares: its id, its description, and ids being unique. */

/**
 * What the model names an entry by. Kept to plain identifiers because it
 * becomes an enum value in a tool's parameter schema, which every provider
 * renders into JSON Schema.
 */
export const ToolEntryId = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]*$/, 'Expected lowercase letters, digits, "_" or "-"');

/** Guidance the model reads: what the entry is and when to use it. Tenant copy. */
export const ToolDescription = z.string().min(1);

export const uniqueIds = (entries: { id: string }[]) =>
  new Set(entries.map(entry => entry.id)).size === entries.length;
