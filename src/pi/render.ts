import { readFileSync } from 'node:fs';
import path from 'node:path';
import type {
  Theme,
  ToolDefinition,
  ToolRenderResultOptions,
} from '@earendil-works/pi-coding-agent';
import { type Component, Container, Image, Text } from '@earendil-works/pi-tui';
import { type GenerateDetails } from './tools.js';

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};
const PROMPT_CHARS = 60;

/* eslint-disable no-control-regex -- these patterns match terminal control codes on purpose */
const ESCAPES =
  /\u001b(?:\[[0-?]*[ -/]*[@-~]?|[\]PX^_][^\u0007\u001b\u009c]*[\u0007\u009c]?|[ -/]*[0-~]?)|\u009b[0-?]*[ -/]*[@-~]?|[\u0090\u0098\u009d\u009e\u009f][^\u0007\u001b\u009c]*[\u0007\u009c]?/g;
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
/* eslint-enable no-control-regex */

/**
 * Text from ComfyUI or the model without terminal escape sequences and control characters (newlines and tabs kept):
 * pi's default renderer strips them, and these renderers replace it.
 */
export function plain(text: string): string {
  return text.replace(ESCAPES, '').replace(CONTROLS, '');
}

type RenderContext = Parameters<NonNullable<ToolDefinition['renderResult']>>[3];

/** `<app>: <start of the prompt>`; `generate_image` calls have no app. */
export function renderGenerateCall(
  args: { workflow?: string; prompt?: string },
  theme: Theme,
  _context: RenderContext,
): Component {
  const prompt = plain(args.prompt ?? '');
  const short =
    prompt.length > PROMPT_CHARS ? `${prompt.slice(0, PROMPT_CHARS)}…` : prompt;
  return new Text(
    `${theme.fg('accent', plain(args.workflow ?? 'image'))}: ${short}`,
    0,
    0,
  );
}

interface RenderState {
  /** Image components, built once per tool row: reading the files on every frame is wasteful. */
  images?: { files: string[]; components: Component[] };
}

function images(
  files: string[],
  theme: Theme,
  state: RenderState,
): Component[] {
  if (state.images?.files.join() === files.join())
    return state.images.components;
  const components = files.flatMap((file) => {
    try {
      return [
        new Image(
          readFileSync(file).toString('base64'),
          MIME[path.extname(file).toLowerCase()] ?? 'image/png',
          { fallbackColor: (s) => theme.fg('dim', s) },
          { filename: path.basename(file), maxHeightCells: 20 },
        ),
      ];
    } catch {
      return [];
    }
  });
  state.images = { files, components };
  return components;
}

export function renderGenerateResult(
  result: {
    content: { type: string; text?: string }[];
    details: GenerateDetails;
  },
  options: ToolRenderResultOptions,
  theme: Theme,
  context: RenderContext,
): Component {
  const { progress, outcome } = result.details;
  if (options.isPartial) {
    const text =
      progress?.queuePosition !== undefined
        ? `Waiting in ComfyUI's queue (${progress.queuePosition})`
        : `Generating… ${progress?.seconds ?? 0} s`;
    return new Text(theme.fg('muted', text), 0, 0);
  }
  if (context.isError || !outcome) {
    // Results stored by 0.4.0 have no outcome: their text is drawn plain, not as an error.
    const text = result.content.find((c) => c.type === 'text')?.text ?? '';
    return new Text(
      context.isError ? theme.fg('error', plain(text)) : plain(text),
      0,
      0,
    );
  }
  const seeds = Object.values(outcome.seeds);
  const summary = [
    outcome.width ? `${outcome.width}x${outcome.height}` : '',
    seeds.length ? `seed ${seeds.join(', ')}` : '',
    `${outcome.seconds} s`,
  ]
    .filter(Boolean)
    .join(' · ');
  const lines = [
    ...outcome.files.map((f) => theme.fg('accent', plain(f))),
    theme.fg('muted', plain(summary)),
    ...outcome.notes.map((n) => theme.fg('warning', plain(n))),
  ].join('\n');
  const container = new Container();
  if (context.showImages) {
    const state = context.state as RenderState;
    for (const image of images(outcome.files, theme, state)) {
      container.addChild(image);
    }
  }
  container.addChild(new Text(lines, 0, 0));
  return container;
}
