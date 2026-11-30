import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import type { Tier } from '../core/config.js';

export const SIMPLE_TOOLS = ['generate_image'];
export const FULL_TOOLS = ['comfy_workflow_inputs', 'comfy_generate'];

/** The active tool set with this plugin's tools set to `tier`; every other tool keeps its place. */
export function nextActiveTools(active: string[], tier: Tier): string[] {
  const ours = new Set([...SIMPLE_TOOLS, ...FULL_TOOLS]);
  return [
    ...active.filter((name) => !ours.has(name)),
    ...(tier === 'simple' ? SIMPLE_TOOLS : FULL_TOOLS),
  ];
}

export function activateTier(pi: ExtensionAPI, tier: Tier): void {
  const active = pi.getActiveTools();
  const next = nextActiveTools(active, tier);
  if (next.join() !== active.join()) pi.setActiveTools(next);
}
