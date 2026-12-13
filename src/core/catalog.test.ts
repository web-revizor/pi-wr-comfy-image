import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isImageApp, missingFiles, modelId, selectFiles } from './catalog.js';
import { type ObjectInfo, type UiWorkflow } from './comfy/types.js';
import { globMatch } from './config.js';
import { info, txt2img } from './testing/fixtures.js';

test('an App Mode workflow saving images qualifies, a video one does not', () => {
  assert.equal(isImageApp(txt2img(), info), true);
  const video = txt2img();
  const save = video.nodes.find((n) => n.id === 5);
  if (save) save.type = 'SaveVideo';
  assert.equal(isImageApp(video, info), false);
});

test('a workflow without App Mode outputs does not qualify', () => {
  const wf = txt2img();
  delete wf.extra;
  assert.equal(isImageApp(wf, info), false);
});

test('only .app.json files minus the excluded ones are read', () => {
  const files = [
    'a.app.json',
    'b_laptop.app.json',
    'old/c.app.json',
    'd.json',
    'sub/e.app.json',
  ].map((path) => ({ path, modified: 0 }));
  assert.deepEqual(
    selectFiles(files, ['old/*', '*_laptop*']).map((f) => f.path),
    ['a.app.json', 'sub/e.app.json'],
  );
  assert.equal(modelId('sub/e.app.json'), 'sub/e');
});

test('globs: * stays in a segment, ** crosses them, case-insensitive', () => {
  assert.equal(globMatch('old/*', 'old/a.app.json'), true);
  assert.equal(globMatch('old/*', 'old/x/a.app.json'), false);
  assert.equal(globMatch('old/**', 'old/x/a.app.json'), true);
  assert.equal(globMatch('*_LAPTOP*', 'q_laptop.app.json'), true);
});

const recorded = JSON.parse(
  readFileSync(
    new URL('./testing/object-info-bundled.json', import.meta.url),
    'utf8',
  ),
) as { info: ObjectInfo };
const bundled = (name: string): UiWorkflow =>
  JSON.parse(
    readFileSync(
      new URL(`../../workflows/${name}.app.json`, import.meta.url),
      'utf8',
    ),
  ) as UiWorkflow;

test('the FLUX.3 workflows need nothing more on the ComfyUI they were built with', () => {
  assert.ok(recorded.info.ReferenceMultiLatent, 'fixture holds the node');
  for (const name of ['flux3_klein_t2i', 'flux3_klein_edit']) {
    assert.deepEqual(missingFiles(bundled(name), recorded.info), [], name);
  }
});

test('a ComfyUI without FLUX.3 support marks the FLUX.3 workflows as missing something', () => {
  const old = structuredClone(recorded.info);
  delete old.ReferenceMultiLatent;
  const typeSpec = old.CLIPLoader?.input.required?.type;
  assert.ok(Array.isArray(typeSpec?.[0]) && typeSpec[0].includes('flux3'));
  if (Array.isArray(typeSpec?.[0]))
    typeSpec[0] = typeSpec[0].filter((t) => t !== 'flux3');
  assert.notDeepEqual(missingFiles(bundled('flux3_klein_t2i'), old), []);
  assert.notDeepEqual(missingFiles(bundled('flux3_klein_edit'), old), []);
});

test('the Ideogram 4.6 workflows need nothing more than their model file on the ComfyUI they were built with', () => {
  assert.ok(recorded.info.Ideogram46Snapback, 'fixture holds the node');
  const files = recorded.info.UNETLoader?.input.required?.unet_name?.[0];
  assert.ok(
    Array.isArray(files) &&
      !files.includes('ideogram_4.6_int8_convrot.safetensors'),
  );
  for (const name of ['ideogram46_t2i', 'ideogram46_edit']) {
    assert.deepEqual(
      missingFiles(bundled(name), recorded.info),
      [
        'ideogram_4.6_int8_convrot.safetensors',
        'qwen3vl_8b_int8_convrot.safetensors',
      ],
      name,
    );
  }
});

test('a ComfyUI before Ideogram 4.6 support marks the Ideogram edit workflow as missing something', () => {
  const old = structuredClone(recorded.info);
  delete old.Ideogram46Snapback;
  const missing = missingFiles(bundled('ideogram46_edit'), old);
  assert.ok(
    missing.some((m) => m.includes('Ideogram46Snapback')),
    JSON.stringify(missing),
  );
});

test('App Mode inputs and input images are not reported: the call sets them', () => {
  const info = structuredClone(recorded.info);
  // The saved aspect ratio is an App Mode input; the saved "example.png" an input image.
  const aspect = info.ResolutionSelector?.input.required?.aspect_ratio;
  const opts = aspect?.[1] as { options?: string[] } | undefined;
  assert.ok(opts?.options?.includes('1:1 (Square)'));
  if (opts?.options)
    opts.options = opts.options.filter((o) => o !== '1:1 (Square)');
  const image = info.LoadImage?.input.required?.image;
  if (Array.isArray(image?.[0])) image[0] = [];
  assert.deepEqual(missingFiles(bundled('flux3_klein_t2i'), info), []);
  assert.deepEqual(missingFiles(bundled('flux3_klein_edit'), info), []);
});
