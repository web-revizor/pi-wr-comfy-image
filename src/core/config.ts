import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

export const CONFIG_FILE = path.join(
  os.homedir(),
  '.pi',
  'agent',
  'wr-comfy-image.json',
);
export const CACHE_FILE = path.join(
  os.homedir(),
  '.pi',
  'agent',
  'cache',
  'wr-comfy-image.json',
);

const ConfigSchema = z
  .object({
    /** ComfyUI server. */
    url: z.url().default('http://127.0.0.1:8188'),
    /** Workflows to leave out, as globs on the path under `workflows/`. */
    exclude: z.array(z.string()).default([]),
    /** How long one generation may take before the plugin stops waiting. */
    timeoutMs: z.number().int().positive().default(600_000),
    /** How long a generation may wait in ComfyUI's queue before it is removed from it; 0 = no limit. */
    queueTimeoutMs: z.number().int().nonnegative().default(1_800_000),
    /** Per workflow: which input the prompt text goes to (`<nodeId>.<widget>`). */
    promptInput: z.record(z.string(), z.string()).default({}),
    /** Workflows the simple tool `generate_image` runs. */
    simple: z
      .object({ text: z.string().optional(), edit: z.string().optional() })
      .optional(),
    /** Which tools the agent gets; without it, `simple` when a `simple` block exists (its meaning before `mode`). */
    mode: z.enum(['simple', 'full']).optional(),
  })
  .transform((c) => ({
    ...c,
    mode: c.mode ?? (c.simple ? ('simple' as const) : ('full' as const)),
  }));

export type Config = z.output<typeof ConfigSchema>;
export type SimpleMode = NonNullable<Config['simple']>;
export type Tier = Config['mode'];

/** Writes the given keys (`undefined` removes one); every other setting in the file stays as it is. */
export function saveConfig(
  patch: { mode?: Tier; simple?: SimpleMode | undefined },
  file = CONFIG_FILE,
): void {
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete raw[key];
    else raw[key] = value;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(raw, null, 2)}\n`);
}

/** Reads the config; a missing file means defaults, a broken one is an error. */
export function loadConfig(file = CONFIG_FILE): Config {
  let raw: unknown = {};
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new Error(`${file}: ${(err as Error).message}`, { cause: err });
    }
  }
  const parsed = ConfigSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`${file}: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

/** `*` matches within a path segment, `**` across segments. */
export function globMatch(pattern: string, value: string): boolean {
  const re = pattern
    .split('**')
    .map((part) =>
      part
        .split('*')
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('[^/]*'),
    )
    .join('.*');
  return new RegExp(`^${re}$`, 'i').test(value);
}
