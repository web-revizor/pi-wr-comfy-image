import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { Container, Image } from '@earendil-works/pi-tui';
import { renderGenerateCall, renderGenerateResult } from './render.js';
import { type GenerateDetails } from './tools.js';

const dir = mkdtempSync(path.join(os.tmpdir(), 'pi-comfy-render-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const file = path.join(dir, 'a.png');
const png = Buffer.alloc(24);
Buffer.from('89504e470d0a1a0a', 'hex').copy(png);
png.write('IHDR', 12, 'ascii');
png.writeUInt32BE(64, 16);
png.writeUInt32BE(32, 20);
writeFileSync(file, png);

const theme = { fg: (_c: string, s: string) => s } as never;
const context = (over: object = {}) =>
  ({
    showImages: true,
    isError: false,
    state: {},
    expanded: false,
    ...over,
  }) as never;
const done = (details: GenerateDetails) => ({
  content: [{ type: 'text' as const, text: 'Saved' }],
  details,
});
const outcome = {
  files: [file],
  app: 'a',
  seeds: { '4.seed': 7 },
  width: 64,
  height: 32,
  seconds: 3,
  notes: ['size follows the input image'],
};
const lines = (c: { render: (w: number) => readonly string[] }) =>
  c.render(120).join('\n');

test('result renders one Image per file when showImages is on', () => {
  const c = renderGenerateResult(
    done({ outcome }),
    { expanded: false, isPartial: false },
    theme,
    context(),
  );
  assert.ok(c instanceof Container);
  assert.equal(c.children.filter((x) => x instanceof Image).length, 1);
});

test('result renders paths, size, seed and notes when showImages is off', () => {
  const c = renderGenerateResult(
    done({ outcome }),
    { expanded: false, isPartial: false },
    theme,
    context({ showImages: false }),
  );
  const text = lines(c);
  assert.match(text, /a\.png/);
  assert.match(text, /64x32 · seed 7 · 3 s/);
  assert.match(text, /size follows the input image/);
});

test('a partial result shows the queue, then the seconds', () => {
  const partial = (progress: GenerateDetails['progress']) =>
    lines(
      renderGenerateResult(
        done({ progress }),
        { expanded: false, isPartial: true },
        theme,
        context(),
      ),
    );
  assert.match(
    partial({ promptId: 'p', seconds: 0, queuePosition: 2 }),
    /Waiting in ComfyUI's queue \(2\)/,
  );
  assert.match(partial({ promptId: 'p', seconds: 5 }), /Generating… 5 s/);
});

test('an error result shows the error text', () => {
  const c = renderGenerateResult(
    {
      content: [{ type: 'text', text: 'ComfyUI is not responding' }],
      details: {},
    },
    { expanded: false, isPartial: false },
    theme,
    context({ isError: true }),
  );
  assert.match(lines(c), /ComfyUI is not responding/);
});

test('the call line shows the app and the start of the prompt', () => {
  const c = renderGenerateCall(
    { workflow: 'folder/app', prompt: 'x'.repeat(100) },
    theme,
    context(),
  );
  const text = lines(c);
  assert.match(text, /folder\/app: x+…/);
  assert.ok(text.trimEnd().length < 80);
});

const EVIL =
  'a \u001b]52;c;SGVsbG8=\u0007b \u001b[2Jc \u009b31md\u0000\u0008 \u001b]8;;http://x\u001b\\e';
const assertClean = (text: string) => {
  assert.ok(
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/.test(text),
    JSON.stringify(text),
  );
  assert.doesNotMatch(text, /52;c|\[2J|31m|http/);
};

test('server text is drawn without terminal escape sequences', () => {
  const error = renderGenerateResult(
    { content: [{ type: 'text', text: `boom ${EVIL} end` }], details: {} },
    { expanded: false, isPartial: false },
    theme,
    context({ isError: true }),
  );
  const text = lines(error);
  assertClean(text);
  assert.match(text, /boom a b c d e end/);
  const ok = renderGenerateResult(
    done({
      outcome: {
        ...outcome,
        files: [path.join(dir, `x${EVIL}.png`)],
        notes: [`note ${EVIL}`],
      },
    }),
    { expanded: false, isPartial: false },
    theme,
    context({ showImages: false }),
  );
  assertClean(lines(ok));
});

test('the call line is drawn without terminal escape sequences', () => {
  const text = lines(
    renderGenerateCall(
      { workflow: `w${EVIL}`, prompt: `p${EVIL}` },
      theme,
      context(),
    ),
  );
  assertClean(text);
  assert.match(text, /^wa b c d e: pa b c d e/);
});

test('a result stored by 0.4.0 (no outcome) is not drawn as an error', () => {
  const colors: string[] = [];
  const c = renderGenerateResult(
    {
      content: [{ type: 'text', text: 'Saved 1 image(s):\n- a.png\n33 s' }],
      details: { files: ['a.png'], seeds: {}, seconds: 33 } as never,
    },
    { expanded: false, isPartial: false },
    {
      fg: (color: string, s: string) => {
        colors.push(color);
        return s;
      },
    } as never,
    context({ showImages: false }),
  );
  assert.match(lines(c), /Saved 1 image/);
  assert.ok(!colors.includes('error'), `colors used: ${colors.join(', ')}`);
});
