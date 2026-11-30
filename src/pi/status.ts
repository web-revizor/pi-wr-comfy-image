import type { Progress } from '../core/index.js';

interface StatusUi {
  setStatus(key: string, text: string | undefined): void;
}

/** Running jobs of one UI and the text last set, shared because all jobs use the one 'comfy' footer key. */
interface Shared {
  jobs: Map<symbol, string | undefined>;
  shown?: string;
}

const shared = new WeakMap<StatusUi, Shared>();

function show(ui: StatusUi, state: Shared, text: string | undefined): void {
  if (text === state.shown) return;
  state.shown = text;
  ui.setStatus('comfy', text);
}

/**
 * The footer line of a running generation: its place in ComfyUI's queue, then the seconds. Parallel jobs share the
 * line; it clears when the last one ends.
 */
export function runStatus(ui: StatusUi | undefined): {
  update(progress: Progress): void;
  clear(): void;
} {
  if (!ui) return { update: () => undefined, clear: () => undefined };
  let state = shared.get(ui);
  if (!state) {
    state = { jobs: new Map() };
    shared.set(ui, state);
  }
  const s = state;
  const job = Symbol('job');
  s.jobs.set(job, undefined);
  return {
    update(progress) {
      if (!s.jobs.has(job)) return;
      const text =
        progress.queuePosition === undefined
          ? `ComfyUI: ${progress.seconds} s`
          : `ComfyUI: in queue (${progress.queuePosition})`;
      s.jobs.set(job, text);
      show(ui, s, text);
    },
    clear() {
      if (!s.jobs.delete(job)) return;
      const rest = [...s.jobs.values()].filter((t) => t !== undefined);
      show(ui, s, rest.at(-1));
    },
  };
}
