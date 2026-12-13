import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runStatus } from './status.js';

const recorder = () => {
  const calls: (string | undefined)[] = [];
  return {
    calls,
    ui: {
      setStatus: (_key: string, text: string | undefined) => calls.push(text),
    },
  };
};

test('status text for queue and running', () => {
  const r = recorder();
  const status = runStatus(r.ui);
  status.update({ promptId: 'p', seconds: 0, queuePosition: 3 });
  status.update({ promptId: 'p', seconds: 12 });
  status.clear();
  assert.deepEqual(r.calls, [
    'ComfyUI: in queue (3)',
    'ComfyUI: 12 s',
    undefined,
  ]);
});

test('the same text is not set twice', () => {
  const r = recorder();
  const status = runStatus(r.ui);
  status.update({ promptId: 'p', seconds: 1 });
  status.update({ promptId: 'p', seconds: 1 });
  assert.equal(r.calls.length, 1);
});

test('without a UI nothing happens', () => {
  const status = runStatus(undefined);
  status.update({ promptId: 'p', seconds: 1 });
  status.clear();
});

test('one finished job leaves the status of another running one', () => {
  const r = recorder();
  const a = runStatus(r.ui);
  const b = runStatus(r.ui);
  a.update({ promptId: 'p', seconds: 3 });
  b.update({ promptId: 'p', seconds: 0, queuePosition: 1 });
  a.clear();
  assert.equal(r.calls.at(-1), 'ComfyUI: in queue (1)');
  b.update({ promptId: 'p', seconds: 2 });
  b.clear();
  assert.deepEqual(r.calls.slice(-2), ['ComfyUI: 2 s', undefined]);
});

test('clearing twice does not clear another job', () => {
  const r = recorder();
  const a = runStatus(r.ui);
  const b = runStatus(r.ui);
  a.update({ promptId: 'p', seconds: 1 });
  b.update({ promptId: 'p', seconds: 2 });
  a.clear();
  a.clear();
  assert.equal(r.calls.at(-1), 'ComfyUI: 2 s');
});
