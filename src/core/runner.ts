import { createHash, randomUUID } from 'node:crypto';
import { type CatalogEntry, missingFiles } from './catalog.js';
import {
  type ComfyClient,
  ComfyRequestError,
  type HistoryEntry,
} from './comfy/client.js';
import {
  type ApiPrompt,
  type ObjectInfo,
  type UiWorkflow,
} from './comfy/types.js';
import { toApiPrompt } from './convert/toApiPrompt.js';
import { type InputBlock, resolveParams } from './params.js';

export class RunError extends Error {}

export interface GeneratedImage {
  data: string;
  mimeType: string;
  /** Where ComfyUI saved it: `<type>/<subfolder>/<filename>`. */
  file: string;
}

export interface RunResult {
  promptId: string;
  images: GeneratedImage[];
  seeds: Record<string, number>;
  seconds: number;
}

export interface RunOptions {
  timeoutMs: number;
  /** How long the job may wait in ComfyUI's queue before it is removed from it; no limit when absent. */
  queueTimeoutMs?: number;
  signal?: AbortSignal;
  random?: () => number;
  pollMs?: number;
  /** Called on every poll while the run is going. */
  onProgress?: (progress: Progress) => void;
}

export interface Progress {
  /** The prompt sent to ComfyUI: its websocket progress messages carry this id. */
  promptId: string;
  /** Seconds since the run was queued. */
  seconds: number;
  /** Place in ComfyUI's queue while the job waits to start. */
  queuePosition?: number;
}

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

function extOf(mimeType: string): string {
  return mimeType.split('/')[1]?.replace('jpeg', 'jpg') ?? 'png';
}

/** `node_errors` from a rejected `/prompt`, one line per node. */
export function formatNodeErrors(body: unknown, prompt: ApiPrompt): string {
  const b = body as {
    error?: { message?: string; details?: string };
    node_errors?: Record<
      string,
      { errors?: { message?: string; details?: string }[]; class_type?: string }
    >;
  };
  const lines: string[] = [];
  for (const [id, e] of Object.entries(b?.node_errors ?? {})) {
    const title = prompt[id]?._meta?.title ?? e.class_type ?? id;
    for (const err of e.errors ?? []) {
      lines.push(
        `"${title}" (#${id}): ${err.message ?? ''}${err.details ? ` - ${err.details}` : ''}`,
      );
    }
  }
  if (!lines.length && b?.error) {
    lines.push(
      `${b.error.message ?? 'rejected'}${b.error.details ? ` - ${b.error.details}` : ''}`,
    );
  }
  return lines.join('\n') || 'ComfyUI rejected the prompt';
}

function executionError(
  entry: HistoryEntry,
  prompt: ApiPrompt,
): string | undefined {
  for (const [type, data] of entry.status?.messages ?? []) {
    if (type !== 'execution_error') continue;
    const text = (v: unknown, fallback: string): string =>
      typeof v === 'string' || typeof v === 'number' ? String(v) : fallback;
    const id = text(data.node_id, '');
    const title = prompt[id]?._meta?.title ?? text(data.node_type, id);
    return `"${title}" (#${id}): ${text(data.exception_message, 'failed').trim()}`;
  }
  return entry.status?.status_str === 'error' ? 'execution failed' : undefined;
}

const duration = (ms: number): string =>
  ms >= 60_000
    ? `${Math.round(ms / 60_000)} min`
    : `${Math.round(ms / 1000)} s`;

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

class Aborted extends Error {}

/** Ends a waiting ComfyUI request as soon as the run is aborted, even one that never answers. */
function abortable<T>(request: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return request;
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new Aborted());
    if (signal.aborted) {
      request.catch(() => undefined);
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    request.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(signal.aborted ? new Aborted() : (err as Error));
      },
    );
  });
}

/** Runs one App Mode workflow with the given input and returns its images. */
export async function runWorkflow(
  client: ComfyClient,
  entry: CatalogEntry,
  workflow: UiWorkflow,
  info: ObjectInfo,
  input: InputBlock[],
  opts: RunOptions,
): Promise<RunResult> {
  const started = Date.now();
  const prompt = entry.inputs.find((i) => i.key === entry.prompt);
  const params = resolveParams(input, entry.inputs, prompt, opts.random);

  const missing = missingFiles(workflow, info, params.values);
  if (missing.length) {
    throw new RunError(
      `Not installed in ComfyUI: ${missing.join(', ')}. ` +
        'Never use a model of another family instead. If a param selects this file, ' +
        'comfy_workflow_inputs with verbose lists the installed ones. ' +
        'Otherwise tell the user what is missing, or use a workflow not marked [missing].',
    );
  }

  const signal = opts.signal;
  const step = <T>(request: Promise<T>): Promise<T> =>
    abortable(request, signal);
  /** The job sent to ComfyUI, for the cancel message. */
  let sent: string | undefined;
  /**
   * Set before the job is sent (a send that fails without an answer may still have queued it) and cleared once ComfyUI
   * refused it, finished it or keeps it on purpose: a run that fails while it is set takes the job off the server.
   */
  let live: string | undefined;
  try {
    for (const image of params.images) {
      const name = await step(
        client.uploadImage(
          Buffer.from(image.data, 'base64'),
          // Named by content: uploading the same picture again adds no new file.
          `pi-${createHash('sha256').update(image.data).digest('hex').slice(0, 16)}.${extOf(image.mimeType)}`,
          image.mimeType,
          signal,
        ),
      );
      params.values.set(image.key, name);
    }

    const apiPrompt = toApiPrompt(workflow, info, params.values);
    const promptId = randomUUID();
    sent = live = promptId;
    try {
      await step(client.queuePrompt(apiPrompt, promptId, signal));
    } catch (err) {
      if (err instanceof ComfyRequestError) live = undefined;
      if (err instanceof ComfyRequestError && err.status === 400) {
        throw new RunError(formatNodeErrors(err.body, apiPrompt));
      }
      throw err;
    }

    // The timeout covers the run itself: jobs queued behind others (a batch) must not expire while waiting.
    let deadline: number | undefined;
    let done: HistoryEntry | undefined;
    while (!done) {
      if (signal?.aborted) throw new Aborted();
      let queuePosition: number | undefined;
      if (deadline === undefined) {
        // An unanswered /queue counts as started: the run goes on and its timeout starts.
        queuePosition = await step(
          client.queuePosition(promptId, signal),
        ).catch((err: unknown) => {
          if (err instanceof Aborted) throw err;
          return undefined;
        });
        if (queuePosition === undefined) deadline = Date.now() + opts.timeoutMs;
        else if (
          opts.queueTimeoutMs !== undefined &&
          Date.now() - started > opts.queueTimeoutMs
        ) {
          live = undefined;
          const failed = await client.cancel(promptId).then(
            () => undefined,
            (err: unknown) =>
              err instanceof Error ? err.message : String(err),
          );
          const after = `still in ComfyUI's queue after ${duration(opts.queueTimeoutMs)}`;
          throw new RunError(
            failed === undefined
              ? `${after} - removed prompt ${promptId} from the queue`
              : `${after} - could not remove prompt ${promptId} from the queue: ${failed}`,
          );
        }
      }
      if (deadline !== undefined && Date.now() > deadline) {
        // A slow job is left running: its image still lands in ComfyUI's output.
        live = undefined;
        throw new RunError(
          `no result after ${Math.round(opts.timeoutMs / 1000)} s - ComfyUI keeps prompt ${promptId}`,
        );
      }
      const entryNow = await step(client.history(promptId, signal));
      const failure = entryNow
        ? executionError(entryNow, apiPrompt)
        : undefined;
      if (failure || entryNow?.status?.completed) live = undefined;
      if (failure) throw new RunError(failure);
      if (entryNow?.status?.completed) {
        done = entryNow;
      } else {
        opts.onProgress?.({
          promptId,
          seconds: Math.round((Date.now() - started) / 1000),
          ...(queuePosition === undefined ? {} : { queuePosition }),
        });
        await sleep(opts.pollMs ?? 1000, signal);
      }
    }

    const wanted = new Set(
      (workflow.extra?.linearData?.outputs ?? []).map(String),
    );
    const outputs = Object.entries(done.outputs ?? {});
    const chosen = outputs.some(([id]) => wanted.has(id))
      ? outputs.filter(([id]) => wanted.has(id))
      : outputs;
    const images: GeneratedImage[] = [];
    for (const [, out] of chosen) {
      for (const img of out.images ?? []) {
        const ext = img.filename.split('.').pop()?.toLowerCase() ?? 'png';
        const data = await step(client.view(img, signal));
        images.push({
          data: data.toString('base64'),
          mimeType: MIME[ext] ?? 'image/png',
          file: [img.type, img.subfolder, img.filename]
            .filter(Boolean)
            .join('/'),
        });
      }
    }
    if (!images.length)
      throw new RunError(`prompt ${promptId} finished without images`);
    return {
      promptId,
      images,
      seeds: params.seeds,
      seconds: Math.round((Date.now() - started) / 100) / 10,
    };
  } catch (err) {
    if (live) await client.cancel(live).catch(() => undefined);
    if (!(err instanceof Aborted)) throw err;
    throw new RunError(sent ? `cancelled (prompt ${sent})` : 'cancelled');
  }
}
