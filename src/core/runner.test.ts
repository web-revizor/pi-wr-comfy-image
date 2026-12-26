import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type CatalogEntry } from './catalog.js';
import {
  type ComfyClient,
  ComfyRequestError,
  ComfyUnavailable,
  type HistoryEntry,
} from './comfy/client.js';
import { runWorkflow } from './runner.js';
import { info, txt2img } from './testing/fixtures.js';

const finished: HistoryEntry = {
  status: { completed: true },
  outputs: {
    '5': { images: [{ filename: 'a.png', subfolder: '', type: 'output' }] },
  },
};

function fakeClient(polls: number): {
  client: ComfyClient;
  uploads: string[];
} {
  const uploads: string[] = [];
  let left = polls;
  const client = {
    uploadImage: (_d: Buffer, name: string) => {
      uploads.push(name);
      return Promise.resolve(name);
    },
    queuePrompt: () => Promise.resolve(),
    history: () => Promise.resolve(left-- > 0 ? undefined : finished),
    view: () => Promise.resolve(Buffer.from('png')),
    cancel: () => Promise.resolve(),
    queuePosition: () => Promise.resolve(undefined),
  } as unknown as ComfyClient;
  return { client, uploads };
}

const entry: CatalogEntry = {
  id: 'a',
  file: 'a.app.json',
  modified: 0,
  inputs: [
    { key: '40.image', name: 'image', label: 'P', kind: 'image', default: '' },
  ],
};
const workflow = (): ReturnType<typeof txt2img> => {
  const wf = txt2img();
  wf.nodes.push({ id: 40, type: 'LoadImage', widgets_values: ['in.png'] });
  return wf;
};
const image = (data: string) => ({
  type: 'image' as const,
  data,
  mimeType: 'image/png',
});

test('a workflow whose model is not installed never reaches the queue', async () => {
  let queued = 0;
  const { client } = fakeClient(0);
  client.queuePrompt = () => {
    queued++;
    return Promise.resolve();
  };
  const wf = workflow();
  const loader = wf.nodes[0];
  if (loader) loader.widgets_values = ['gone.safetensors'];
  await assert.rejects(
    runWorkflow(client, entry, wf, info, [], { timeoutMs: 5000, pollMs: 1 }),
    /Not installed in ComfyUI: gone\.safetensors/,
  );
  assert.equal(queued, 0);
});

test('progress is reported on every poll while the run is going', async () => {
  const seen: number[] = [];
  await runWorkflow(fakeClient(2).client, entry, workflow(), info, [], {
    timeoutMs: 5000,
    pollMs: 1,
    onProgress: (p) => seen.push(p.seconds),
  });
  assert.equal(seen.length, 2);
});

test('progress carries the id of the prompt sent to ComfyUI', async () => {
  const ids: string[] = [];
  const result = await runWorkflow(
    fakeClient(2).client,
    entry,
    workflow(),
    info,
    [],
    { timeoutMs: 5000, pollMs: 1, onProgress: (p) => ids.push(p.promptId) },
  );
  assert.deepEqual(ids, [result.promptId, result.promptId]);
});

test('progress reports the queue position while pending', async () => {
  const { client } = fakeClient(3);
  const positions = [2, 1];
  let asked = 0;
  client.queuePosition = () => {
    asked++;
    return Promise.resolve(positions.shift());
  };
  const seen: (number | undefined)[] = [];
  await runWorkflow(client, entry, workflow(), info, [], {
    timeoutMs: 5000,
    pollMs: 1,
    onProgress: (p) => seen.push(p.queuePosition),
  });
  assert.deepEqual(seen, [2, 1, undefined]);
  assert.equal(asked, 3, 'the queue is not asked again once the job left it');
});

test('a failing queue check does not fail the run and starts the timeout', async () => {
  const { client } = fakeClient(2);
  let asked = 0;
  client.queuePosition = () => {
    asked++;
    return Promise.reject(new Error('/queue -> HTTP 500'));
  };
  const result = await runWorkflow(client, entry, workflow(), info, [], {
    timeoutMs: 5000,
    pollMs: 1,
  });
  assert.equal(result.images.length, 1);
  assert.equal(asked, 1, 'treated as started, not asked again');
});

test('the timeout starts when the job leaves the queue', async () => {
  const { client } = fakeClient(1000);
  const pendingUntil = Date.now() + 700;
  client.queuePosition = () =>
    Promise.resolve(Date.now() < pendingUntil ? 1 : undefined);
  let left = -1;
  client.history = () => {
    if (left < 0 && Date.now() >= pendingUntil) left = 2;
    return Promise.resolve(left-- === 0 ? finished : undefined);
  };
  const result = await runWorkflow(client, entry, workflow(), info, [], {
    timeoutMs: 600,
    pollMs: 5,
  });
  assert.equal(result.images.length, 1);
});

test('a job stuck in the queue fails after queueTimeoutMs and leaves the queue', async () => {
  const { client } = fakeClient(1_000_000);
  client.queuePosition = () => Promise.resolve(1);
  const cancelled: string[] = [];
  client.cancel = (id: string) => {
    cancelled.push(id);
    return Promise.resolve();
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    await assert.rejects(
      runWorkflow(client, entry, workflow(), info, [], {
        timeoutMs: 10,
        queueTimeoutMs: 60,
        pollMs: 5,
        signal: controller.signal,
      }),
      /still in ComfyUI's queue after 0 s - removed prompt \S+ from the queue/,
    );
  } finally {
    clearTimeout(timer);
  }
  assert.equal(cancelled.length, 1);
});

test('a request that never answers does not outlive the abort', async () => {
  const { client } = fakeClient(0);
  const never = () => new Promise<never>(() => undefined);
  client.queuePosition = never;
  client.history = never;
  const cancelled: string[] = [];
  client.cancel = (id: string) => {
    cancelled.push(id);
    return Promise.resolve();
  };
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 20);
  const outcome = await Promise.race([
    runWorkflow(client, entry, workflow(), info, [], {
      timeoutMs: 50,
      queueTimeoutMs: 50,
      pollMs: 5,
      signal: controller.signal,
    }).then(
      () => 'resolved',
      (err: Error) => err.message,
    ),
    new Promise((r) => setTimeout(() => r('still waiting after 500 ms'), 500)),
  ]);
  assert.match(String(outcome), /^cancelled \(prompt \S+\)$/);
  assert.equal(cancelled.length, 1);
});

test('a job that cannot be taken out of the queue says so', async () => {
  const { client } = fakeClient(1_000_000);
  client.queuePosition = () => Promise.resolve(1);
  client.cancel = () => Promise.reject(new Error('HTTP 500'));
  await assert.rejects(
    runWorkflow(client, entry, workflow(), info, [], {
      timeoutMs: 10,
      queueTimeoutMs: 30,
      pollMs: 5,
    }),
    /still in ComfyUI's queue after 0 s - could not remove prompt \S+ from the queue: HTTP 500/,
  );
});

/** A client whose cancel calls are recorded, with the id of the job it accepted. */
function cancelRecorder(): {
  client: ComfyClient;
  cancelled: string[];
  queued: () => string;
} {
  const { client } = fakeClient(1_000_000);
  const cancelled: string[] = [];
  let queuedId = '';
  client.queuePrompt = (_p: unknown, id: string) => {
    queuedId = id;
    return Promise.resolve();
  };
  client.cancel = (id: string) => {
    cancelled.push(id);
    return Promise.resolve();
  };
  return { client, cancelled, queued: () => queuedId };
}

test('a job given up after a failed request is cancelled on the server', async () => {
  const r = cancelRecorder();
  r.client.history = () =>
    Promise.reject(new ComfyUnavailable('did not answer within 60 s'));
  await assert.rejects(
    runWorkflow(r.client, entry, workflow(), info, [], {
      timeoutMs: 1000,
      pollMs: 5,
    }),
    /did not answer/,
  );
  assert.deepEqual(r.cancelled, [r.queued()]);

  const s = cancelRecorder();
  const send = s.client.queuePrompt.bind(s.client);
  s.client.queuePrompt = async (p, id) => {
    await send(p, id);
    throw new ComfyUnavailable('did not answer within 60 s');
  };
  await assert.rejects(
    runWorkflow(s.client, entry, workflow(), info, [], {
      timeoutMs: 1000,
      pollMs: 5,
    }),
  );
  assert.deepEqual(s.cancelled, [s.queued()]);
});

test('a job the server refused, finished or still runs past timeoutMs is not cancelled', async () => {
  const refused = cancelRecorder();
  refused.client.queuePrompt = () =>
    Promise.reject(new ComfyRequestError('/prompt -> HTTP 400', 400, {}));
  await assert.rejects(
    runWorkflow(refused.client, entry, workflow(), info, [], {
      timeoutMs: 1000,
      pollMs: 5,
    }),
  );
  assert.deepEqual(refused.cancelled, []);

  const failed = cancelRecorder();
  failed.client.history = () =>
    Promise.resolve({ status: { status_str: 'error', completed: false } });
  await assert.rejects(
    runWorkflow(failed.client, entry, workflow(), info, [], {
      timeoutMs: 1000,
      pollMs: 5,
    }),
    /execution failed/,
  );
  assert.deepEqual(failed.cancelled, []);

  const slow = cancelRecorder();
  await assert.rejects(
    runWorkflow(slow.client, entry, workflow(), info, [], {
      timeoutMs: 20,
      pollMs: 5,
    }),
    /no result after 0 s - ComfyUI keeps prompt/,
  );
  assert.deepEqual(slow.cancelled, []);
});

test('waiting leaves no abort listeners behind', async () => {
  const { signal } = new AbortController();
  let live = 0;
  const add = signal.addEventListener.bind(signal);
  const remove = signal.removeEventListener.bind(signal);
  signal.addEventListener = ((...a: Parameters<typeof add>) => {
    live++;
    add(...a);
  }) as typeof signal.addEventListener;
  signal.removeEventListener = ((...a: Parameters<typeof remove>) => {
    live--;
    remove(...a);
  }) as typeof signal.removeEventListener;
  await runWorkflow(fakeClient(3).client, entry, workflow(), info, [], {
    timeoutMs: 5000,
    pollMs: 1,
    signal,
  });
  assert.equal(live, 0);
});

test('the same image is uploaded under the same name, another under another', async () => {
  const { client, uploads } = fakeClient(0);
  const run = (data: string) =>
    runWorkflow(client, entry, workflow(), info, [image(data)], {
      timeoutMs: 5000,
      pollMs: 1,
    });
  await run('AAAA');
  await run('AAAA');
  await run('BBBB');
  assert.equal(uploads[0], uploads[1]);
  assert.notEqual(uploads[0], uploads[2]);
});
