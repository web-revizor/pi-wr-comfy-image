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

test('the Ideogram 4.6 workflows need only their own model files on the ComfyUI they were built with', () => {
  for (const node of [
    'Ideogram46Snapback',
    'Ideogram46MagicPrompt',
    'ComfySwitchNode',
  ])
    assert.ok(recorded.info[node], `fixture holds ${node}`);
  const own = [
    'ideogram_4.6_int8_convrot.safetensors',
    'qwen3vl_8b_int8_convrot.safetensors',
    'qwen3vl_8b_ideogram_4.6_magic_prompt_lora_bf16.safetensors',
  ];
  // The server without the Ideogram files: whatever the recording machine had installed.
  const without = structuredClone(recorded.info);
  for (const [type, input] of [
    ['UNETLoader', 'unet_name'],
    ['CLIPLoader', 'clip_name'],
    ['LoraLoader', 'lora_name'],
  ] as const) {
    const spec = without[type]?.input.required?.[input];
    assert.ok(spec && Array.isArray(spec[0]), `${type}.${input}`);
    spec[0] = spec[0].filter((f) => !own.includes(String(f)));
  }
  for (const name of ['ideogram46_t2i', 'ideogram46_edit']) {
    assert.deepEqual(
      [...missingFiles(bundled(name), without)].sort(),
      [...own].sort(),
      name,
    );
  }
});

test('a ComfyUI before Ideogram 4.6 support marks both Ideogram workflows as missing something', () => {
  for (const [name, node] of [
    ['ideogram46_edit', 'Ideogram46Snapback'],
    ['ideogram46_t2i', 'Ideogram46MagicPrompt'],
    ['ideogram46_edit', 'Ideogram46MagicPrompt'],
  ] as const) {
    const old = structuredClone(recorded.info);
    delete old[node];
    const missing = missingFiles(bundled(name), old);
    assert.ok(
      missing.some((m) => m.includes(node)),
      `${name} without ${node}: ${JSON.stringify(missing)}`,
    );
  }
});

test('the MOSS-Image workflows need nothing more on the ComfyUI they were built with', () => {
  for (const name of ['moss_t2i', 'moss_edit'])
    assert.deepEqual(missingFiles(bundled(name), recorded.info), [], name);
});

test('a ComfyUI before MOSS-Image support marks both MOSS workflows as missing something', () => {
  const old = structuredClone(recorded.info);
  delete old.TextEncodeMOSSImageEdit;
  assert.ok(
    missingFiles(bundled('moss_edit'), old).some((m) =>
      m.includes('TextEncodeMOSSImageEdit'),
    ),
  );
  const typeSpec = old.CLIPLoader?.input.required?.type;
  assert.ok(Array.isArray(typeSpec?.[0]) && typeSpec[0].includes('moss_image'));
  if (Array.isArray(typeSpec?.[0]))
    typeSpec[0] = typeSpec[0].filter((t) => t !== 'moss_image');
  assert.notDeepEqual(missingFiles(bundled('moss_t2i'), old), []);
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
