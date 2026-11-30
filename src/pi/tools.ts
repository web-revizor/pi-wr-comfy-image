import type {
  AgentToolUpdateCallback,
  ToolAnnotations,
  ToolDefinition,
} from '@earendil-works/pi-coding-agent';
import { type Static, type TSchema, Type } from 'typebox';
import { type SimpleMode } from '../core/config.js';
import {
  type AppSummary,
  type ComfyCore,
  type GenerateOutcome,
  type GenerateRequest,
  type Progress,
  SIZES,
} from '../core/index.js';
import { renderGenerateCall, renderGenerateResult } from './render.js';
import { runStatus } from './status.js';
import {
  COMFY_NAMESPACE,
  FULL_GUIDELINES,
  SIMPLE_GUIDELINES,
} from './guidance.js';

export const OUTPUT_SCHEMA = Type.Object({
  files: Type.Array(Type.String(), {
    description: 'Saved images, absolute paths',
  }),
  app: Type.String(),
  seeds: Type.Record(Type.String(), Type.Number()),
  width: Type.Optional(Type.Number()),
  height: Type.Optional(Type.Number()),
  seconds: Type.Number(),
  notes: Type.Array(Type.String(), {
    description: 'What the app did differently from the request',
  }),
});

/** What a generate result keeps for rendering: the outcome, or the progress while running. */
export interface GenerateDetails {
  outcome?: GenerateOutcome;
  progress?: Progress;
}

/** Called after every call that may have refreshed the app list. */
export interface ToolDeps {
  core: ComfyCore;
  afterCall: () => void;
}

const ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};
const COMMON = {
  exposure: 'direct',
  namespace: COMFY_NAMESPACE,
} as const;

/** A string schema limited to the given values; a plain enum every provider accepts. */
const stringEnum = (values: readonly string[], description: string) =>
  Type.Unsafe<string>({ type: 'string', enum: [...values], description });

const SIZE_PARAM = stringEnum(SIZES, 'Output size: 1K, 2K or 4K');

export function resultText(outcome: GenerateOutcome): string {
  const seeds = Object.values(outcome.seeds);
  return [
    `Saved ${outcome.files.length} image(s):`,
    ...outcome.files.map((f) => `- ${f}`),
    outcome.width ? `${outcome.width}x${outcome.height}` : '',
    seeds.length ? `seed: ${seeds.join(', ')}` : '',
    `${outcome.seconds} s`,
    ...outcome.notes.map((n) => `Note: ${n}`),
    'Read a file to look at it.',
  ]
    .filter(Boolean)
    .join('\n');
}

async function generate(
  deps: ToolDeps,
  req: GenerateRequest,
  signal: AbortSignal | undefined,
  onUpdate: AgentToolUpdateCallback<GenerateDetails> | undefined,
  ctx: {
    cwd: string;
    ui?: { setStatus(key: string, text: string | undefined): void };
  },
) {
  const status = runStatus(ctx.ui);
  try {
    const outcome = await deps.core.generate(req, {
      cwd: ctx.cwd,
      signal,
      onProgress: (progress) => {
        status.update(progress);
        onUpdate?.({
          content: [
            {
              type: 'text',
              text:
                progress.queuePosition === undefined
                  ? `Generating... ${progress.seconds} s`
                  : `Waiting in ComfyUI's queue (${progress.queuePosition})`,
            },
          ],
          details: { progress },
        });
      },
    });
    // Paths only: an image in the result costs tokens on every later turn,
    // and the model can read the file when it needs to look.
    return {
      content: [{ type: 'text' as const, text: resultText(outcome) }],
      details: { outcome },
      structuredContent: { ...outcome },
    };
  } finally {
    status.clear();
    deps.afterCall();
  }
}

/** Moves keys the schema does not declare into `params`, where a model meant them to go. */
export function foldIntoParams(args: unknown, schema: TSchema): unknown {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return args;
  const known = new Set(
    Object.keys((schema as { properties: object }).properties),
  );
  const out: Record<string, unknown> = {};
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (known.has(key)) out[key] = value;
    else extra[key] = value;
  }
  if (!Object.keys(extra).length) return args;
  const params = out.params;
  // A params value that is not an object is left for pi's validation to report.
  if (
    params !== undefined &&
    (!params || typeof params !== 'object' || Array.isArray(params))
  )
    return args;
  out.params = { ...extra, ...params };
  return out;
}

const list = (apps: AppSummary[], pick: (a: AppSummary) => string): string =>
  apps.map(pick).join(', ') || 'none yet';

export function fullTools(deps: ToolDeps): ToolDefinition<TSchema, unknown>[] {
  const apps = deps.core.cachedApps();
  const inputsParams = Type.Object({
    workflow: Type.Optional(
      Type.String({ description: 'Workflow name; omit to list all' }),
    ),
    verbose: Type.Optional(
      Type.Boolean({
        description: 'Also show node titles, full keys and every choice',
      }),
    ),
  });
  const generateParams = Type.Object({
    workflow: Type.String({ description: 'Workflow name' }),
    prompt: Type.Optional(
      Type.String({ description: 'What to generate, or the edit instruction' }),
    ),
    images: Type.Optional(
      Type.Array(Type.String(), {
        description:
          'Input image files inside the project (relative paths, or the paths an earlier result returned; png, jpg, webp or gif), in the order the workflow takes them',
      }),
    ),
    aspect_ratio: Type.Optional(
      Type.String({
        description: 'W:H, e.g. "16:9"; for workflows that list aspect ratios',
      }),
    ),
    size: Type.Optional(SIZE_PARAM),
    params: Type.Optional(
      Type.Record(
        Type.String(),
        Type.Union([Type.String(), Type.Number(), Type.Boolean()]),
        {
          description: 'Workflow params by name, e.g. {"seed": 42, "steps": 8}',
        },
      ),
    ),
  });
  const sizes = (a: AppSummary): string =>
    [
      a.aspectRatios.length ? `aspect_ratio ${a.aspectRatios.join('|')}` : '',
      a.hasSize ? 'size' : '',
    ]
      .filter(Boolean)
      .join(', ');

  const inputsTool: ToolDefinition<typeof inputsParams, { count: number }> = {
    ...COMMON,
    name: 'comfy_workflow_inputs',
    label: 'ComfyUI workflows',
    promptSnippet: 'List ComfyUI image workflows and their params',
    annotations: { ...ANNOTATIONS, readOnlyHint: true, idempotentHint: true },
    description:
      'Lists the ComfyUI image workflows and the params each one accepts (name: type or choices (= default, or random each run)). ' +
      'Call it before comfy_generate to see the param names. ' +
      `Workflows: ${list(apps, (a) => a.id)}.`,
    parameters: inputsParams,
    async execute(_id, params: Static<typeof inputsParams>) {
      try {
        const text = await deps.core.describe(params.workflow, params.verbose);
        return {
          content: [{ type: 'text', text }],
          details: { count: deps.core.cachedApps().length },
        };
      } finally {
        deps.afterCall();
      }
    },
  };

  const generateTool: ToolDefinition<typeof generateParams, GenerateDetails> = {
    ...COMMON,
    name: 'comfy_generate',
    label: 'ComfyUI generate',
    promptSnippet: 'Generate or edit images with a ComfyUI workflow',
    promptGuidelines: FULL_GUIDELINES,
    annotations: ANNOTATIONS,
    // ComfyUI runs one job at a time.
    executionMode: 'sequential',
    outputSchema: OUTPUT_SCHEMA,
    renderCall: renderGenerateCall,
    renderResult: renderGenerateResult,
    description:
      'Generates images with a ComfyUI workflow, saves them in the project under .pi/images/ and returns their paths. ' +
      'Example: {"workflow":"<name>","prompt":"a red fox in snow, watercolor","aspect_ratio":"16:9","params":{"seed":42}}. ' +
      'Param names are exactly as listed below; unset params keep the workflow defaults; ' +
      'a wrong value is answered with the allowed ones. For image-to-image pass input files in "images". ' +
      'comfy_workflow_inputs shows choices, ranges and defaults.\n' +
      `Workflows:\n${
        apps
          .map((a) => {
            const s = sizes(a);
            return s ? `${a.line} [${s}]` : a.line;
          })
          .join('\n') || 'none yet'
      }`,
    parameters: generateParams,
    // Models often put workflow params beside `params` ({"seed": 42}); pi would drop them silently.
    prepareArguments: (args) => foldIntoParams(args, generateParams) as never,
    execute: (_id, params, signal, onUpdate, ctx) =>
      generate(
        deps,
        {
          app: params.workflow,
          prompt: params.prompt,
          images: params.images,
          params: params.params,
          aspectRatio: params.aspect_ratio,
          size: params.size,
        },
        signal,
        onUpdate,
        ctx,
      ),
  };
  return [inputsTool, generateTool] as ToolDefinition<TSchema, unknown>[];
}

interface SimpleParams {
  prompt: string;
  image?: string;
  aspect_ratio?: string;
  size?: string;
}

export function simpleTool(
  deps: ToolDeps,
  simple: SimpleMode | undefined,
): ToolDefinition<TSchema, unknown> {
  const text = deps.core.cachedApps().find((a) => a.id === simple?.text);
  const ratios = text?.aspectRatios ?? [];
  const aspect =
    ratios.length === 0
      ? undefined
      : ratios[0] === 'any'
        ? Type.String({ description: 'Aspect ratio W:H, e.g. "16:9"' })
        : stringEnum(ratios, 'Aspect ratio of a new image');
  const params = Type.Object({
    prompt: Type.String({
      description: 'What to generate, or the edit instruction',
    }),
    image: Type.Optional(
      Type.String({
        description: 'Image file inside the project to edit; omit to create',
      }),
    ),
    ...(aspect ? { aspect_ratio: Type.Optional(aspect) } : {}),
    ...(text?.hasSize ? { size: Type.Optional(SIZE_PARAM) } : {}),
  });
  const extras = [aspect ? '"aspect_ratio"' : '', text?.hasSize ? '"size"' : '']
    .filter(Boolean)
    .join(' and ');

  const tool: ToolDefinition<typeof params, GenerateDetails> = {
    ...COMMON,
    name: 'generate_image',
    label: 'Generate image',
    promptSnippet: 'Generate an image, or edit an image file',
    promptGuidelines: SIMPLE_GUIDELINES,
    annotations: ANNOTATIONS,
    executionMode: 'sequential',
    outputSchema: OUTPUT_SCHEMA,
    renderCall: renderGenerateCall,
    renderResult: renderGenerateResult,
    description:
      'Generates an image and returns the path of the saved file. ' +
      'To create: {"prompt":"a red fox in snow, watercolor"}. ' +
      'To edit: {"prompt":"make it winter","image":"photo.png"}, where prompt says only what to change.' +
      (extras ? ` A new image can also take ${extras}.` : ''),
    parameters: params,
    execute: (_id, raw, signal, onUpdate, ctx) => {
      const p = raw as SimpleParams;
      const app = p.image ? simple?.edit : simple?.text;
      if (!app) {
        throw new Error(
          `Stop. Tell the user: no workflow is set for ${p.image ? 'editing' : 'creating'} images; they can pick one with /comfy-mode simple.`,
        );
      }
      return generate(
        deps,
        {
          app,
          prompt: p.prompt,
          images: p.image ? [p.image] : [],
          aspectRatio: p.aspect_ratio,
          size: p.size,
        },
        signal,
        onUpdate,
        ctx,
      );
    },
  };
  return tool as ToolDefinition<TSchema, unknown>;
}
