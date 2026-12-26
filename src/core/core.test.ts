import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { type Config } from './config.js';
import { createCore, ParamsError } from './index.js';
import { fakeComfy } from './testing/fakeComfy.js';
import { resolutionApp, txt2img } from './testing/fixtures.js';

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
  queueTimeoutMs: 0,
  promptInput: {},
  mode: 'full',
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

test('every ComfyUI address has the /api prefix', async () => {
  const server = fakeComfy();
  await core().generate({ app: 'a', prompt: 'a fox' }, { cwd: tmp });
  assert.ok(server.requests.length >= 5);
  assert.deepEqual(
    server.requests.filter((r) => !/^[A-Z]+ \/api\//.test(r)),
    [],
  );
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

test('a short name runs the one app it matches, and says which', async () => {
  fakeComfy({ 'folder/a.app.json': txt2img() });
  const outcome = await core().generate(
    { app: 'a', prompt: 'x' },
    { cwd: tmp },
  );
  assert.equal(outcome.app, 'folder/a');
  assert.ok(path.basename(outcome.files[0] ?? '').startsWith('folder_a-'));
  assert.deepEqual(outcome.notes, ['ran workflow "folder/a"']);
});

test('a short name matching several apps is refused with all of them', async () => {
  fakeComfy({ 'x/a.app.json': txt2img(), 'y/a.app.json': txt2img() });
  await assert.rejects(
    core().generate({ app: 'a' }, { cwd: tmp }),
    (err: Error) =>
      err instanceof ParamsError &&
      err.message.includes('"x/a"') &&
      err.message.includes('"y/a"'),
  );
});

test('describe takes a short name too', async () => {
  fakeComfy({ 'folder/a.app.json': txt2img() });
  assert.match(await core().describe('a'), /^folder\/a/);
});

test('failures of a short name count against the app it ran', async () => {
  const server = fakeComfy({ 'folder/a.app.json': txt2img() });
  server.promptStatus = 500;
  const c = core();
  await assert.rejects(c.generate({ app: 'a', prompt: 'x' }, { cwd: tmp }));
  await assert.rejects(
    c.generate({ app: 'folder/a', prompt: 'x' }, { cwd: tmp }),
  );
  await assert.rejects(
    c.generate({ app: 'a', prompt: 'x' }, { cwd: tmp }),
    /^Error: Stop\./,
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

test('aspect_ratio and size reach the app own inputs', async () => {
  const server = fakeComfy({ 'r.app.json': resolutionApp() });
  await core().generate(
    { app: 'r', prompt: 'x', aspectRatio: '16:9', size: '2K' },
    { cwd: tmp },
  );
  assert.deepEqual(
    {
      aspect: server.prompts[0]?.['7']?.inputs.aspect_ratio,
      mp: server.prompts[0]?.['7']?.inputs.megapixels,
    },
    { aspect: '16:9 (Widescreen)', mp: 4 },
  );
});

test('an explicit param wins over size', async () => {
  const server = fakeComfy({ 'r.app.json': resolutionApp() });
  await core().generate(
    { app: 'r', prompt: 'x', size: '4K', params: { megapixels: 2 } },
    { cwd: tmp },
  );
  assert.equal(server.prompts[0]?.['7']?.inputs.megapixels, 2);
});

test('the outcome reports the saved image size and the notes', async () => {
  fakeComfy();
  const outcome = await core().generate(
    { app: 'a', prompt: 'x' },
    { cwd: tmp },
  );
  assert.deepEqual(
    { w: outcome.width, h: outcome.height },
    { w: 1368, h: 768 },
  );
});

test('apps list the aspect ratios and size they offer', async () => {
  fakeComfy({ 'a.app.json': txt2img(), 'r.app.json': resolutionApp() });
  const apps = await core().apps();
  assert.deepEqual(
    apps.map((a) => [a.id, a.aspectRatios, a.hasSize]),
    [
      ['a', [], false],
      ['r', ['1:1', '3:2', '16:9'], true],
    ],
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

/** ComfyUI that never answers requests whose path ends with `stall`; like real fetch, they end only on their signal. */
function stalling(stall: string): void {
  const fake = globalThis.fetch;
  globalThis.fetch = ((input: string, init?: RequestInit) =>
    new URL(String(input)).pathname.endsWith(stall)
      ? new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason as Error),
          );
        })
      : fake(input, init)) as typeof fetch;
}

const settlesWithin = (run: Promise<unknown>, ms: number): Promise<string> =>
  Promise.race([
    run.then(
      () => 'resolved',
      () => 'rejected',
    ),
    new Promise<string>((r) =>
      setTimeout(() => r(`still waiting after ${ms} ms`), ms),
    ),
  ]);

test('Esc ends a generation that is still reading the workflow list or the workflow', async () => {
  fakeComfy();
  stalling('/api/object_info');
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 20);
  assert.equal(
    await settlesWithin(
      core().generate(
        { app: 'a', prompt: 'x' },
        { cwd: tmp, signal: controller.signal },
      ),
      500,
    ),
    'rejected',
  );

  // The catalog is read; the run reads the workflow file again.
  fakeComfy();
  const c = core();
  await c.refresh();
  stalling('a.app.json');
  const again = new AbortController();
  setTimeout(() => again.abort(), 20);
  assert.equal(
    await settlesWithin(
      c.generate({ app: 'a', prompt: 'x' }, { cwd: tmp, signal: again.signal }),
      500,
    ),
    'rejected',
  );
});

test('input images are read only from inside the project', async () => {
  const wf = txt2img();
  wf.nodes.push({ id: 40, type: 'LoadImage', widgets_values: ['in.png'] });
  wf.extra?.linearData?.inputs?.push(['40', 'image']);
  const server = fakeComfy({ 'a.app.json': wf });
  const project = path.join(tmp, 'project');
  const outside = path.join(tmp, 'outside');
  mkdirSync(path.join(project, 'pics'), { recursive: true });
  mkdirSync(outside, { recursive: true });
  writeFileSync(path.join(outside, 'secret.png'), 'OUTSIDE');
  writeFileSync(path.join(project, 'pics', 'in.png'), 'INSIDE');
  symlinkSync(outside, path.join(project, 'link'), 'junction');
  const c = core();
  const uploads = () =>
    server.requests.filter((r) => r === 'POST /api/upload/image').length;
  for (const file of [
    '../outside/secret.png',
    path.join(outside, 'secret.png'),
    'link/secret.png',
    '\\\\server\\share\\secret.png',
    '//server/share/secret.png',
    'C:secret.png',
  ]) {
    await assert.rejects(
      c.generate({ app: 'a', prompt: 'x', images: [file] }, { cwd: project }),
      (err: Error) =>
        err instanceof ParamsError &&
        err.message.includes('inside the project'),
      file,
    );
  }
  assert.equal(uploads(), 0);
  const first = await c.generate(
    { app: 'a', prompt: 'x', images: ['pics/in.png'] },
    { cwd: project },
  );
  assert.equal(uploads(), 1);
  // An earlier result (absolute path under .pi/images) feeds the next edit.
  await c.generate(
    { app: 'a', prompt: 'x', images: [first.files[0] ?? ''] },
    { cwd: project },
  );
  assert.equal(uploads(), 2);
});
