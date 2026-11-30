import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { type Config } from './config.js';
import { createCore, ParamsError } from './index.js';
import { fakeComfy } from './testing/fakeComfy.js';
import { txt2img } from './testing/fixtures.js';

const realFetch = globalThis.fetch;
const tmp = mkdtempSync(path.join(os.tmpdir(), 'pi-comfy-core-'));
after(() => {
  globalThis.fetch = realFetch;
  rmSync(tmp, { recursive: true, force: true });
});

const config: Config = {
  url: 'http://comfy',
  exclude: [],
  timeoutMs: 5000,
  promptInput: {},
};
let n = 0;
const core = () =>
  createCore(config, { cacheFile: path.join(tmp, `cache-${++n}.json`) });

test('generate saves images and returns paths, seeds, seconds', async () => {
  fakeComfy();
  const outcome = await core().generate(
    { app: 'a', prompt: 'a fox', params: { seed: 7 } },
    { cwd: tmp },
  );
  assert.equal(outcome.app, 'a');
  assert.equal(outcome.files.length, 1);
  assert.ok(outcome.files[0]?.startsWith(path.join(tmp, '.pi', 'images')));
  assert.ok(existsSync(outcome.files[0] ?? ''));
  assert.deepEqual(Object.values(outcome.seeds), [7]);
  assert.equal(typeof outcome.seconds, 'number');
  assert.deepEqual(outcome.notes, []);
});

test('an app added after startup is found on the next call', async () => {
  const server = fakeComfy();
  const c = core();
  assert.deepEqual(
    (await c.apps()).map((a) => a.id),
    ['a'],
  );
  server.files['b.app.json'] = txt2img();
  const outcome = await c.generate({ app: 'b', prompt: 'x' }, { cwd: tmp });
  assert.equal(outcome.app, 'b');
  assert.deepEqual(
    c.cachedApps().map((a) => a.id),
    ['a', 'b'],
  );
});

test('a wrong param is a ParamsError and does not count as a failure', async () => {
  fakeComfy();
  const c = core();
  for (let i = 0; i < 3; i++) {
    await assert.rejects(
      c.generate({ app: 'a', params: { nope: 1 } }, { cwd: tmp }),
      (err: Error) =>
        err instanceof ParamsError && !err.message.startsWith('Stop.'),
    );
  }
});

test('two real failures block the app', async () => {
  const server = fakeComfy();
  server.promptStatus = 500;
  const c = core();
  const run = () => c.generate({ app: 'a', prompt: 'x' }, { cwd: tmp });
  await assert.rejects(run(), /Do not change other params/);
  await assert.rejects(run(), /Do not change other params/);
  await assert.rejects(run(), /^Error: Stop\. Tell the user:/);
});

test('an unknown app names the close match', async () => {
  fakeComfy({ 'folder/a.app.json': txt2img() });
  await assert.rejects(
    core().generate({ app: 'a' }, { cwd: tmp }),
    (err: Error) =>
      err instanceof ParamsError && err.message.includes('"folder/a"'),
  );
});

test('apps come from the cache when ComfyUI is down', async () => {
  const server = fakeComfy();
  const cacheFile = path.join(tmp, 'shared-cache.json');
  await createCore(config, { cacheFile }).apps();
  server.up = false;
  const offline = createCore(config, { cacheFile });
  await assert.rejects(offline.refresh(), /not responding/);
  assert.deepEqual(
    (await offline.apps()).map((a) => a.id),
    ['a'],
  );
});

test('describe lists every app, or one, or says which exist', async () => {
  fakeComfy();
  const c = core();
  assert.match(await c.describe(), /^a/m);
  assert.match(await c.describe('a'), /seed/);
  assert.match(
    await c.describe('zzz'),
    /No ComfyUI workflow "zzz"\. Available: a/,
  );
});
