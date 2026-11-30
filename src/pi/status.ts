import type { Progress } from '../core/index.js';

interface StatusUi {
  setStatus(key: string, text: string | undefined): void;
}

/** The footer line of a running generation: its place in ComfyUI's queue, then the seconds. */
export function runStatus(ui: StatusUi | undefined): {
  update(progress: Progress): void;
  clear(): void;
} {
  let last: string | undefined;
  return {
    update(progress) {
      const text =
        progress.queuePosition === undefined
          ? `ComfyUI: ${progress.seconds} s`
          : `ComfyUI: in queue (${progress.queuePosition})`;
      if (text === last) return;
      last = text;
      ui?.setStatus('comfy', text);
    },
    clear() {
      last = undefined;
      ui?.setStatus('comfy', undefined);
    },
  };
}
