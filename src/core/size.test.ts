import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type AppInput, appInputs } from './appInputs.js';
import { ParamsError } from './params.js';
import { aspectRatios, pngSize, resolveSize, sizeControls } from './size.js';
import { info, resolutionApp } from './testing/fixtures.js';

const selectorChoices = [
  '1:1 (Square)',
  '2:3 (Portrait Photo)',
  '3:2 (Photo)',
  '16:9 (Widescreen)',
  '9:16 (Portrait Widescreen)',
];
const aspect = (choices = selectorChoices): AppInput => ({
  key: '6.aspect_ratio',
  name: 'aspect_ratio',
  label: 'Size',
  kind: 'combo',
  choices,
  default: choices[0],
});
const megapixels: AppInput = {
  key: '6.megapixels',
  name: 'megapixels',
  label: 'Size',
  kind: 'float',
  default: 1,
  min: 0.1,
  max: 16,
  step: 0.1,
};
const longSide: AppInput = {
  key: '22.long_side',
  name: 'long_side',
  label: 'Size',
  kind: 'int',
  default: 640,
  min: 64,
  max: 2048,
  step: 16,
};
const side = (name: 'width' | 'height', step?: number): AppInput => ({
  key: `3.${name}`,
  name,
  label: 'Latent',
  kind: 'int',
  default: 1024,
  min: 16,
  max: 2048,
  ...(step ? { step } : {}),
});
const prompt: AppInput = {
  key: '2.text',
  name: 'prompt',
  label: 'Prompt',
  kind: 'string',
  default: '',
};
const image: AppInput = {
  key: '4.image',
  name: 'image',
  label: 'Input',
  kind: 'image',
  default: '',
};
const none = new Set<string>();

test('16:9 picks the combo choice with the same ratio', () => {
  const r = resolveSize([aspect(), megapixels], { aspectRatio: '16:9' }, none);
  assert.deepEqual(r.values, { aspect_ratio: '16:9 (Widescreen)' });
  assert.deepEqual(r.notes, []);
});

test('an equal ratio in other numbers matches too', () => {
  const r = resolveSize([aspect()], { aspectRatio: '32:18' }, none);
  assert.equal(r.values.aspect_ratio, '16:9 (Widescreen)');
});

test('a ratio the app does not offer is refused with the offered ones', () => {
  assert.throws(
    () => resolveSize([aspect()], { aspectRatio: '21:9' }, none),
    (err: Error) =>
      err instanceof ParamsError &&
      err.message.includes('1:1, 2:3, 3:2, 16:9, 9:16'),
  );
});

test('size sets megapixels: 1K 1, 2K 4, 4K 16', () => {
  for (const [size, mp] of [
    ['1K', 1],
    ['2K', 4],
    ['4K', 16],
  ] as const) {
    assert.equal(
      resolveSize([aspect(), megapixels], { size }, none).values.megapixels,
      mp,
    );
  }
});

test('a megapixels field of a dynamic combo is a size control', () => {
  const field: AppInput = {
    ...megapixels,
    key: '13.resolution.megapixels',
  };
  assert.equal(sizeControls([field]).size, field);
  assert.equal(resolveSize([field], { size: '2K' }, none).values.megapixels, 4);
});

test('size sets long_side, clamped to its max and noted', () => {
  const r = resolveSize([longSide], { size: '4K' }, none);
  assert.equal(r.values.long_side, 2048);
  assert.match(r.notes.join(), /long_side limited to 2048 by the workflow/);
  assert.equal(
    resolveSize([longSide], { size: '1K' }, none).values.long_side,
    1024,
  );
});

test('16:9 at 1K on a width / height pair gives 1368x768 with step 8', () => {
  const r = resolveSize(
    [side('width'), side('height')],
    { aspectRatio: '16:9', size: '1K' },
    none,
  );
  assert.deepEqual(r.values, { width: 1368, height: 768 });
});

test('a pair keeps its default area without size and rounds to its step', () => {
  const pair = [side('width', 16), side('height', 16)];
  assert.deepEqual(resolveSize(pair, { aspectRatio: '1:1' }, none).values, {
    width: 1024,
    height: 1024,
  });
  assert.deepEqual(
    resolveSize(pair, { aspectRatio: '16:9', size: '1K' }, none).values,
    { width: 1360, height: 768 },
  );
});

test('a pair side over max is clamped and noted', () => {
  const r = resolveSize(
    [side('width'), side('height')],
    { aspectRatio: '1:1', size: '4K' },
    none,
  );
  assert.deepEqual(r.values, { width: 2048, height: 2048 });
  assert.equal(r.notes.length, 2);
});

test('explicit params win over aspect_ratio and size', () => {
  const r = resolveSize(
    [aspect(), megapixels],
    { aspectRatio: '16:9', size: '2K' },
    new Set(['aspect_ratio', 'megapixels']),
  );
  assert.deepEqual(r.values, {});
});

test('an app with images but no controls notes that size follows the image', () => {
  const r = resolveSize(
    [prompt, image],
    { aspectRatio: '16:9', size: '2K' },
    none,
  );
  assert.deepEqual(r.values, {});
  assert.deepEqual(r.notes, [
    'aspect follows the input image',
    'size follows the input image',
  ]);
});

test('a text app without controls refuses aspect_ratio and size', () => {
  assert.throws(
    () => resolveSize([prompt], { aspectRatio: '16:9' }, none),
    /leave out aspect_ratio/,
  );
  assert.throws(
    () => resolveSize([prompt], { size: '1K' }, none),
    /leave out size/,
  );
});

test('malformed aspect ratios and sizes are refused with the accepted forms', () => {
  for (const aspectRatio of ['16x9', 'wide', '0:1', '16:0']) {
    assert.throws(
      () => resolveSize([aspect()], { aspectRatio }, none),
      (err: Error) => err instanceof ParamsError && err.message.includes('W:H'),
    );
  }
  for (const size of ['8K', '1024']) {
    assert.throws(
      () => resolveSize([megapixels], { size }, none),
      (err: Error) =>
        err instanceof ParamsError && err.message.includes('1K, 2K or 4K'),
    );
  }
});

test('two aspect combos or two size inputs are not guessed', () => {
  const second = { ...aspect(), key: '9.aspect_ratio', name: 'aspect_ratio_2' };
  const c = sizeControls([
    aspect(),
    second,
    megapixels,
    { ...megapixels, key: '7.megapixels', name: 'mp2' },
  ]);
  assert.equal(c.aspect, undefined);
  assert.equal(c.size, undefined);
});

test('width and height on different nodes are no pair', () => {
  const height = { ...side('height'), key: '8.height' };
  assert.equal(sizeControls([side('width'), height]).pair, undefined);
});

test('a combo with one ratio choice is not an aspect control', () => {
  assert.equal(sizeControls([aspect(['from image', '1:1'])]).aspect, undefined);
});

test('offered ratios: the combo ratios, any for a pair, none otherwise', () => {
  assert.deepEqual(aspectRatios([aspect(['from image', '1:1', '16:9'])]), [
    '1:1',
    '16:9',
  ]);
  assert.deepEqual(aspectRatios([side('width'), side('height')]), ['any']);
  assert.deepEqual(aspectRatios([prompt]), []);
});

test('step comes from object_info into the app inputs', () => {
  const inputs = appInputs(resolutionApp(), info);
  assert.equal(inputs.find((i) => i.name === 'megapixels')?.step, 0.1);
});

test('png size is read from the header', () => {
  const png = Buffer.alloc(24);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(png);
  png.write('IHDR', 12, 'ascii');
  png.writeUInt32BE(1368, 16);
  png.writeUInt32BE(768, 20);
  assert.deepEqual(pngSize(png), { width: 1368, height: 768 });
  assert.equal(pngSize(Buffer.from('nope')), undefined);
});
