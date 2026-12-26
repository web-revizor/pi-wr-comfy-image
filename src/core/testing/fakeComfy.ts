import { type ApiPrompt, type UiWorkflow } from '../comfy/types.js';
import { info, txt2img } from './fixtures.js';

/** State of the fake ComfyUI server; tests change it between calls. */
export interface FakeComfy {
  /** Workflow files under `workflows/`, with their content. */
  files: Record<string, UiWorkflow>;
  /** Every API prompt queued, in order. */
  prompts: ApiPrompt[];
  /** HTTP status `/prompt` answers with; 200 queues the job. */
  promptStatus: number;
  /** False: every request fails as if the server were down. */
  up: boolean;
  /** Requests made, as `<method> <path>`. */
  requests: string[];
  /** True: jobs never finish (to test waiting and abort). */
  stuck: boolean;
}

/** PNG signature and IHDR header of a 1368x768 image. */
const PNG = Buffer.alloc(24);
Buffer.from('89504e470d0a1a0a', 'hex').copy(PNG);
PNG.write('IHDR', 12, 'ascii');
PNG.writeUInt32BE(1368, 16);
PNG.writeUInt32BE(768, 20);

/** Replaces `fetch` with a ComfyUI that finishes every job at once with one image. Returns its state. */
export function fakeComfy(
  files: Record<string, UiWorkflow> = { 'a.app.json': txt2img() },
): FakeComfy {
  const state: FakeComfy = {
    files,
    prompts: [],
    promptStatus: 200,
    up: true,
    requests: [],
    stuck: false,
  };
  const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { status });
  globalThis.fetch = ((input: string, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    state.requests.push(`${method} ${url.pathname}`);
    if (!state.up) return Promise.reject(new TypeError('fetch failed'));
    const p = decodeURIComponent(url.pathname);
    if (p === '/api/object_info') return Promise.resolve(json(info));
    if (p === '/api/userdata' && url.searchParams.get('dir') === 'workflows') {
      return Promise.resolve(
        json(Object.keys(state.files).map((f) => ({ path: f, modified: 1 }))),
      );
    }
    if (p.startsWith('/api/userdata/workflows/')) {
      const wf = state.files[p.slice('/api/userdata/workflows/'.length)];
      return Promise.resolve(wf ? json(wf) : json({}, 404));
    }
    if (p === '/api/prompt') {
      if (state.promptStatus !== 200) {
        return Promise.resolve(json({ error: 'boom' }, state.promptStatus));
      }
      const body = JSON.parse(init?.body as string) as { prompt: ApiPrompt };
      state.prompts.push(body.prompt);
      return Promise.resolve(json({}));
    }
    if (p === '/api/queue') return Promise.resolve(json({ queue_pending: [] }));
    if (p.startsWith('/api/history/')) {
      if (state.stuck) return Promise.resolve(json({}));
      const id = p.slice('/api/history/'.length);
      return Promise.resolve(
        json({
          [id]: {
            status: { completed: true },
            outputs: {
              '5': {
                images: [{ filename: 'o.png', subfolder: '', type: 'output' }],
              },
            },
          },
        }),
      );
    }
    if (p === '/api/view') return Promise.resolve(new Response(PNG));
    if (p === '/api/upload/image')
      return Promise.resolve(json({ name: 'in.png' }));
    return Promise.resolve(json({}, 404));
  }) as typeof fetch;
  return state;
}
