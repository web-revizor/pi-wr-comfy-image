import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextActiveTools } from './tiers.js';

test('the simple tier replaces the comfy tools and keeps the rest in order', () => {
  assert.deepEqual(
    nextActiveTools(
      ['read', 'codemode', 'comfy_generate', 'comfy_workflow_inputs', 'mcp__x'],
      'simple',
    ),
    ['read', 'codemode', 'mcp__x', 'generate_image'],
  );
});

test('the full tier replaces generate_image with both full tools', () => {
  assert.deepEqual(nextActiveTools(['generate_image', 'bash'], 'full'), [
    'bash',
    'comfy_workflow_inputs',
    'comfy_generate',
  ]);
});

test('switching to the active tier changes nothing', () => {
  const active = ['read', 'comfy_workflow_inputs', 'comfy_generate'];
  assert.deepEqual(nextActiveTools(active, 'full'), active);
});
