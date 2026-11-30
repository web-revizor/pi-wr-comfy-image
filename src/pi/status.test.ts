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
  status.update({ seconds: 0, queuePosition: 3 });
  status.update({ seconds: 12 });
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
  status.update({ seconds: 1 });
  status.update({ seconds: 1 });
  assert.equal(r.calls.length, 1);
});

test('without a UI nothing happens', () => {
  const status = runStatus(undefined);
  status.update({ seconds: 1 });
  status.clear();
});
