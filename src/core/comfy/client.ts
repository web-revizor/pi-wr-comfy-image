import { type ApiPrompt, type ObjectInfo, type UiWorkflow } from './types.js';

export class ComfyUnavailable extends Error {}

export class ComfyRequestError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export interface HistoryEntry {
  status?: {
    status_str?: string;
    completed?: boolean;
    messages?: [string, Record<string, unknown>][];
  };
  outputs?: Record<
    string,
    { images?: { filename: string; subfolder: string; type: string }[] }
  >;
}

/** How long one HTTP request may take: covers an image upload or download from a remote server. */
export const REQUEST_TIMEOUT_MS = 60_000;
/** Cancel runs while the run is failing, often because ComfyUI stopped answering: it waits less. */
const CANCEL_TIMEOUT_MS = 10_000;

/** The ComfyUI HTTP API, as far as this package uses it. */
export class ComfyClient {
  readonly baseUrl: string;
  private readonly requestTimeoutMs: number;

  constructor(baseUrl: string, requestTimeoutMs = REQUEST_TIMEOUT_MS) {
    this.baseUrl = baseUrl;
    this.requestTimeoutMs = requestTimeoutMs;
  }

  /** Every request ends after `requestTimeoutMs`, or earlier when `signal` (the run's abort) fires. */
  private async request(
    pathname: string,
    init?: RequestInit,
    signal?: AbortSignal,
    timeoutMs = this.requestTimeoutMs,
  ): Promise<Response> {
    const timeout = AbortSignal.timeout(timeoutMs);
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl.replace(/\/+$/, '')}${pathname}`, {
        ...init,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new ComfyUnavailable(
        timeout.aborted
          ? `ComfyUI at ${this.baseUrl} did not answer within ${Math.round(timeoutMs / 1000)} s`
          : `ComfyUI at ${this.baseUrl} is not responding - start it`,
      );
    }
    if (!res.ok) {
      const body: unknown = await res.json().catch(() => undefined);
      throw new ComfyRequestError(
        `${pathname} -> HTTP ${res.status}`,
        res.status,
        body,
      );
    }
    return res;
  }

  async objectInfo(signal?: AbortSignal): Promise<ObjectInfo> {
    const res = await this.request('/api/object_info', undefined, signal);
    return (await res.json()) as ObjectInfo;
  }

  /** Workflow files under `user/default/workflows`, relative paths with `/`. */
  async listWorkflows(
    signal?: AbortSignal,
  ): Promise<{ path: string; modified: number }[]> {
    const res = await this.request(
      '/api/userdata?dir=workflows&recurse=true&full_info=true',
      undefined,
      signal,
    );
    const list = (await res.json()) as { path: string; modified: number }[];
    return list.map((f) => ({ ...f, path: f.path.replaceAll('\\', '/') }));
  }

  async readWorkflow(
    relPath: string,
    signal?: AbortSignal,
  ): Promise<UiWorkflow> {
    const res = await this.request(
      `/api/userdata/${encodeURIComponent(`workflows/${relPath}`)}`,
      undefined,
      signal,
    );
    return (await res.json()) as UiWorkflow;
  }

  /**
   * Saves a workflow file under `user/default/workflows` (folders are created).
   * Returns false, without writing, when the file exists and `overwrite` is off.
   */
  async saveWorkflow(
    relPath: string,
    body: string,
    overwrite = false,
  ): Promise<boolean> {
    try {
      await this.request(
        `/api/userdata/${encodeURIComponent(`workflows/${relPath}`)}?overwrite=${overwrite}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
        },
      );
      return true;
    } catch (err) {
      if (err instanceof ComfyRequestError && err.status === 409) return false;
      throw err;
    }
  }

  /** Uploads an input image; returns the name to put into `LoadImage.image`. */
  async uploadImage(
    data: Buffer,
    filename: string,
    mimeType: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const form = new FormData();
    form.append(
      'image',
      new Blob([new Uint8Array(data)], { type: mimeType }),
      filename,
    );
    form.append('type', 'input');
    form.append('overwrite', 'true');
    const res = await this.request(
      '/api/upload/image',
      { method: 'POST', body: form },
      signal,
    );
    const body = (await res.json()) as { name: string; subfolder?: string };
    return body.subfolder ? `${body.subfolder}/${body.name}` : body.name;
  }

  async queuePrompt(
    prompt: ApiPrompt,
    promptId: string,
    signal?: AbortSignal,
  ): Promise<void> {
    await this.request(
      '/api/prompt',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt, prompt_id: promptId }),
      },
      signal,
    );
  }

  async history(
    promptId: string,
    signal?: AbortSignal,
  ): Promise<HistoryEntry | undefined> {
    const res = await this.request(
      `/api/history/${promptId}`,
      undefined,
      signal,
    );
    const body = (await res.json()) as Record<string, HistoryEntry>;
    return body[promptId];
  }

  async view(
    image: {
      filename: string;
      subfolder: string;
      type: string;
    },
    signal?: AbortSignal,
  ): Promise<Buffer> {
    const q = new URLSearchParams(image);
    const res = await this.request(
      `/api/view?${q.toString()}`,
      undefined,
      signal,
    );
    return Buffer.from(await res.arrayBuffer());
  }

  /** 1-based place among the jobs waiting to start; undefined once running or done. */
  async queuePosition(
    promptId: string,
    signal?: AbortSignal,
  ): Promise<number | undefined> {
    const res = await this.request('/api/queue', undefined, signal);
    const body = (await res.json()) as {
      queue_pending?: [number, string, ...unknown[]][];
    };
    const pending = [...(body.queue_pending ?? [])].sort((a, b) => a[0] - b[0]);
    const index = pending.findIndex((job) => job[1] === promptId);
    return index < 0 ? undefined : index + 1;
  }

  /** Dequeues or interrupts this one job only; a finished id is a no-op. */
  async cancel(promptId: string): Promise<void> {
    await this.request(
      `/api/jobs/${promptId}/cancel`,
      { method: 'POST' },
      undefined,
      Math.min(this.requestTimeoutMs, CANCEL_TIMEOUT_MS),
    );
  }
}
