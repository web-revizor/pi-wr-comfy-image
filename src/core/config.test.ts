import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { loadConfig, saveConfig } from './config.js';

const dir = mkdtempSync(path.join(os.tmpdir(), 'pi-comfy-config-'));
after(() => rmSync(dir, { recursive: true, force: true }));
let n = 0;
const file = (body: unknown): string => {
  const f = path.join(dir, `c${++n}.json`);
  writeFileSync(f, JSON.stringify(body));
  return f;
};

test('a config with a simple block and no mode loads as simple', () => {
  assert.equal(loadConfig(file({ simple: { text: 'a' } })).mode, 'simple');
});

test('an empty config loads as full', () => {
  assert.equal(loadConfig(file({})).mode, 'full');
  assert.equal(loadConfig(path.join(dir, 'missing.json')).mode, 'full');
});

test('an explicit mode wins over the simple block', () => {
  assert.equal(
    loadConfig(file({ mode: 'full', simple: { text: 'a' } })).mode,
    'full',
  );
});

test('an unknown mode is an error naming the file', () => {
  const f = file({ mode: 'turbo' });
  assert.throws(
    () => loadConfig(f),
    (err: Error) => err.message.includes(f),
  );
});

test('saveConfig keeps unknown keys and url', () => {
  const f = file({ url: 'http://x:1', exclude: ['a'], custom: 1 });
  saveConfig({ mode: 'full' }, f);
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), {
    url: 'http://x:1',
    exclude: ['a'],
    custom: 1,
    mode: 'full',
  });
});

test('saveConfig with simple undefined removes only that block', () => {
  const f = file({ timeoutMs: 5, simple: { text: 'a' }, mode: 'simple' });
  saveConfig({ simple: undefined, mode: 'full' }, f);
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), {
    timeoutMs: 5,
    mode: 'full',
  });
});

test('saveConfig creates the file when there is none', () => {
  const f = path.join(dir, 'sub', 'new.json');
  saveConfig({ mode: 'simple', simple: { text: 'a' } }, f);
  assert.equal(loadConfig(f).mode, 'simple');
});

test('queueTimeoutMs defaults to 30 min and 0 turns the limit off', () => {
  assert.equal(loadConfig(file({})).queueTimeoutMs, 1_800_000);
  assert.equal(loadConfig(file({ queueTimeoutMs: 0 })).queueTimeoutMs, 0);
  assert.throws(() => loadConfig(file({ queueTimeoutMs: -1 })));
});
