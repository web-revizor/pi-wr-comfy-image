import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { ComfyClient } from './client.js';

const realFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = realFetch;
});

test('queue position follows the queue number, not the list order', async () => {
  globalThis.fetch = () =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          queue_running: [[3, 'run', {}]],
          queue_pending: [
            [7, 'late', {}],
            [5, 'early', {}],
          ],
        }),
      ),
    );
  const client = new ComfyClient('http://comfy');
  assert.equal(await client.queuePosition('early'), 1);
  assert.equal(await client.queuePosition('late'), 2);
  assert.equal(await client.queuePosition('run'), undefined);
});

/** A ComfyUI that accepts every request and never answers. */
const silent = (): string[] => {
  const seen: string[] = [];
  globalThis.fetch = ((input: string, init?: RequestInit) => {
    seen.push(String(input));
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () =>
        reject(init.signal?.reason as Error),
      );
    });
  }) as typeof fetch;
  return seen;
};

test('a request that never answers fails after the per-request limit', async () => {
  silent();
  const client = new ComfyClient('http://comfy', 50);
  await assert.rejects(
    client.history('x'),
    /ComfyUI at http:\/\/comfy did not answer within 0 s/,
  );
  await assert.rejects(client.cancel('x'), /did not answer/);
});

test('a request ends when the run is aborted', async () => {
  silent();
  const client = new ComfyClient('http://comfy');
  const controller = new AbortController();
  const pending = client.history('x', controller.signal);
  controller.abort();
  await assert.rejects(pending);
});
