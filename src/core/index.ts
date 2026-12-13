/**
 * The plugin core: finds ComfyUI App Mode image workflows ("apps"), describes their inputs and runs them.
 * Knows nothing about pi; the pi layer in `src/pi/` turns this API into tools.
 */
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { describeInputs, summaryLine } from './appInputs.js';
import {
  buildCatalog,
  type Catalog,
  catalogEntry,
  type CatalogEntry,
  readCache,
  writeCache,
} from './catalog.js';
import { ComfyClient } from './comfy/client.js';
import { CACHE_FILE, type Config, CONFIG_FILE } from './config.js';
import { FailureGuard } from './guard.js';
import { type InstallResult, installWorkflows } from './install.js';
import { type InputBlock, ParamsError } from './params.js';
import { type Progress, runWorkflow } from './runner.js';
import { saveImages } from './save.js';
import { aspectRatios, hasSize, pngSize, resolveSize } from './size.js';

export { CONFIG_FILE, type Config, loadConfig } from './config.js';
export { INSTALL_DIR, type InstallResult } from './install.js';
export { ParamsError } from './params.js';
export { type AppInput, type InputCondition } from './appInputs.js';
export { visibleInputs } from './visibility.js';
export { type Progress } from './runner.js';
export { SIZES, type SizeName } from './size.js';

/** Where generated images go, relative to the session's working directory. */
export const IMAGES_DIR = path.join('.pi', 'images');

export interface AppSummary {
  /** Workflow path under `workflows/` without `.app.json`, e.g. `pi-wr-comfy-image/qwen21_t2i`. */
  id: string;
  /** One line: the app and its inputs, as tool descriptions list it. */
  line: string;
  /** Number of image inputs. */
  takesImages: number;
  /** Model files or node types the server lacks. */
  missing: string[];
  /** Ratios `aspect_ratio` accepts (`any` for a width / height pair); empty when the app has no aspect control. */
  aspectRatios: string[];
  /** Whether `size` changes the output size. */
  hasSize: boolean;
}

export interface GenerateRequest {
  app: string;
  prompt?: string;
  /** Input image files, relative to `cwd`. */
  images?: string[];
  params?: Record<string, string | number | boolean>;
  /** `W:H`, e.g. `16:9`. */
  aspectRatio?: string;
  /** `1K`, `2K` or `4K`. */
  size?: string;
}

export interface GenerateOutcome {
  /** Absolute paths of the saved images. */
  files: string[];
  app: string;
  seeds: Record<string, number>;
  /** Size of the first saved image, when it is a PNG. */
  width?: number;
  height?: number;
  seconds: number;
  /** What the app did differently from the request, e.g. a clamped size. */
  notes: string[];
}

export interface GenerateOptions {
  cwd: string;
  signal?: AbortSignal;
  onProgress?: (progress: Progress) => void;
}

export interface ComfyCore {
  /** Reads the apps from ComfyUI; throws when it is down. */
  refresh(): Promise<AppSummary[]>;
  /** The apps from ComfyUI, or the last known ones when it is down. */
  apps(): Promise<AppSummary[]>;
  /** The last known apps, without asking ComfyUI. */
  cachedApps(): AppSummary[];
  /** Inputs of one app or of all, as text for the model. */
  describe(app?: string, verbose?: boolean): Promise<string>;
  generate(
    req: GenerateRequest,
    opts: GenerateOptions,
  ): Promise<GenerateOutcome>;
  /** Copies the bundled workflows into ComfyUI. */
  install(): Promise<InstallResult>;
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function stamp(date: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

function isInside(root: string, file: string): boolean {
  const rel = path.relative(root, file);
  return (
    !!rel &&
    rel !== '..' &&
    !rel.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(rel)
  );
}

/**
 * Reads an input image named by path. Only files whose real path is inside the project are read (`.pi/images`
 * included): the path comes from the model, and the image is uploaded to ComfyUI.
 */
function readImage(cwd: string, file: string): InputBlock {
  const outside = new ParamsError(
    `${file}: only images inside the project folder can be used; copy the image into the project first`,
  );
  // UNC (\\server\share, //server/share) and drive-relative (C:x.png) paths.
  if (/^[\\/]{2}/.test(file) || /^[A-Za-z]:(?![\\/])/.test(file)) throw outside;
  const full = path.resolve(cwd, file);
  const mimeType = MIME_BY_EXT[path.extname(full).slice(1).toLowerCase()];
  if (!mimeType)
    throw new ParamsError(`${file}: not a png, jpg, webp or gif image`);
  // Checked on the name first, so a missing file outside reads as outside, then on the real path (links).
  if (!isInside(cwd, full)) throw outside;
  try {
    const real = realpathSync.native(full);
    if (!isInside(realpathSync.native(cwd), real)) throw outside;
    return {
      type: 'image',
      data: readFileSync(real).toString('base64'),
      mimeType,
    };
  } catch (err) {
    if (err === outside) throw err;
    throw new ParamsError(`${file}: ${message(err)}`, { cause: err });
  }
}

function summary(entry: CatalogEntry): AppSummary {
  return {
    id: entry.id,
    line: summaryLine(
      entry.id,
      entry.inputs,
      entry.inputs.find((i) => i.key === entry.prompt),
      entry.missing,
    ),
    takesImages: entry.inputs.filter((i) => i.kind === 'image').length,
    missing: entry.missing ?? [],
    aspectRatios: aspectRatios(entry.inputs),
    hasSize: hasSize(entry.inputs),
  };
}

export function createCore(
  config: Config,
  opts: { cacheFile?: string; now?: () => Date } = {},
): ComfyCore {
  const cacheFile = opts.cacheFile ?? CACHE_FILE;
  const now = opts.now ?? (() => new Date());
  const client = new ComfyClient(config.url);
  const failures = new FailureGuard();
  let catalog: Catalog | undefined;
  let entries = readCache(cacheFile);

  const ids = (): string => entries.map((e) => e.id).join(', ') || 'none yet';

  const refresh = async (signal?: AbortSignal): Promise<AppSummary[]> => {
    catalog = await buildCatalog(client, config, signal);
    entries = catalog.entries;
    writeCache(cacheFile, entries);
    return entries.map(summary);
  };

  const apps = async (): Promise<AppSummary[]> => {
    try {
      return await refresh();
    } catch {
      return entries.map(summary);
    }
  };

  /** The full name, or the one app whose name ends with `/<name>`; models often drop the folder. */
  const match = (name: string): { id?: string; several: string[] } => {
    if (entries.some((e) => e.id === name)) return { id: name, several: [] };
    const ends = entries
      .filter((e) => e.id.endsWith(`/${name}`))
      .map((e) => e.id);
    return ends.length === 1 ? { id: ends[0], several: [] } : { several: ends };
  };

  const resolveApp = async (
    name: string,
    signal?: AbortSignal,
  ): Promise<string> => {
    // An app added after startup is not in the catalog yet.
    if (!catalog || !match(name).id) await refresh(signal);
    const { id, several } = match(name);
    if (id) return id;
    throw new ParamsError(
      several.length
        ? `"${name}" matches several ComfyUI workflows: ${several.map((s) => `"${s}"`).join(', ')}. Use the full name.`
        : `No ComfyUI workflow "${name}". Use one of these names exactly: ${ids()}`,
    );
  };

  const run = async (
    req: GenerateRequest,
    o: GenerateOptions,
  ): Promise<GenerateOutcome> => {
    const current = catalog;
    const cached = entries.find((e) => e.id === req.app);
    if (!current || !cached)
      throw new ParamsError(`No ComfyUI workflow "${req.app}".`);
    // The app may have been edited in ComfyUI since the catalog was read.
    const workflow = await client.readWorkflow(cached.file, o.signal);
    const entry = catalogEntry(
      cached.file,
      cached.modified,
      workflow,
      current.info,
      config,
    );

    // Params may name an input by its short name or its key; either one wins over aspect_ratio / size.
    const named = Object.keys(req.params ?? {});
    const explicit = new Set(
      entry.inputs
        .filter((i) => named.includes(i.name) || named.includes(i.key))
        .map((i) => i.name),
    );
    const size = resolveSize(
      entry.inputs,
      { aspectRatio: req.aspectRatio, size: req.size },
      explicit,
    );
    const params = { ...size.values, ...req.params };

    const input: InputBlock[] = [];
    if (req.prompt) input.push({ type: 'text', text: req.prompt });
    if (Object.keys(params).length) {
      input.push({ type: 'text', text: JSON.stringify(params) });
    }
    for (const file of req.images ?? []) input.push(readImage(o.cwd, file));

    const result = await runWorkflow(
      client,
      entry,
      workflow,
      current.info,
      input,
      {
        timeoutMs: config.timeoutMs,
        ...(config.queueTimeoutMs
          ? { queueTimeoutMs: config.queueTimeoutMs }
          : {}),
        signal: o.signal,
        onProgress: o.onProgress,
      },
    );
    const files = saveImages(
      path.join(o.cwd, IMAGES_DIR),
      `${req.app.replaceAll('/', '_')}-${stamp(now())}`,
      result.images,
    );
    const first = result.images[0];
    const dims = first ? pngSize(Buffer.from(first.data, 'base64')) : undefined;
    return {
      files,
      app: req.app,
      seeds: result.seeds,
      ...(dims ?? {}),
      seconds: result.seconds,
      notes: size.notes,
    };
  };

  return {
    refresh: () => refresh(),
    apps,
    cachedApps: () => entries.map(summary),
    async describe(app, verbose) {
      await apps();
      const id = app === undefined ? undefined : match(app).id;
      const list = app ? entries.filter((e) => e.id === id) : entries;
      if (!list.length) {
        return (
          `No ComfyUI workflow${app ? ` "${app}"` : 's'}. ` +
          `Available: ${ids()}. They come from ComfyUI App Mode (${config.url}); settings: ${CONFIG_FILE}`
        );
      }
      return list
        .map((e) =>
          describeInputs(
            e.id,
            e.inputs,
            e.inputs.find((i) => i.key === e.prompt),
            verbose,
            e,
          ),
        )
        .join('\n\n');
    },
    async generate(req, o) {
      const app = await resolveApp(req.app, o.signal);
      failures.check(app);
      try {
        const outcome = await run({ ...req, app }, o);
        if (app !== req.app) outcome.notes.unshift(`ran workflow "${app}"`);
        failures.succeed(app);
        return outcome;
      } catch (err) {
        // A wrong param is answered with its fix; only real failures count.
        if (err instanceof ParamsError || o.signal?.aborted) throw err;
        failures.fail(app, message(err));
        throw new Error(
          `${message(err)}\nDo not change other params to get around this. If it fails again, tell the user.`,
          { cause: err },
        );
      }
    },
    async install() {
      const info = catalog?.info ?? (await client.objectInfo());
      const result = await installWorkflows(client, info);
      await refresh();
      return result;
    },
  };
}
