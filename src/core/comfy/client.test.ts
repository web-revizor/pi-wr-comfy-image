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
