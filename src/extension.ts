/**
 * pi extension: two plain tools over ComfyUI App Mode workflows that produce
 * images - `comfy_workflow_inputs` lists them with their parameters, and
 * `comfy_generate` runs one and saves the images into the current project -
 * or, in simple mode, one `generate_image` tool over two configured workflows.
 * Commands: `/comfy-install-workflows` and `/comfy-simple`.
 */
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';
import { saveConfig, type SimpleMode } from './core/config.js';
import {
  type ComfyCore,
  createCore,
  type GenerateOutcome,
  type GenerateRequest,
  INSTALL_DIR,
  loadConfig,
} from './core/index.js';

const LOG = '[wr-comfy-image]';

interface GenerateParams {
  workflow: string;
  prompt?: string;
  images?: string[];
  params?: Record<string, string | number | boolean>;
}

interface GenerateDetails {
  files: string[];
  seeds: Record<string, number>;
  seconds: number;
}

interface GenerateResult {
  content: { type: 'text'; text: string }[];
  details: GenerateDetails;
}

type UpdateCallback = (update: GenerateResult) => void;

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function resultText(outcome: GenerateOutcome): string {
  const seeds = Object.values(outcome.seeds);
  return [
    `Saved ${outcome.files.length} image(s):`,
    ...outcome.files.map((f) => `- ${f}`),
    seeds.length ? `seed: ${seeds.join(', ')}` : '',
    `${outcome.seconds} s`,
    'Read a file to look at it.',
  ]
    .filter(Boolean)
    .join('\n');
}

export default async function comfyImage(pi: ExtensionAPI): Promise<void> {
  let core: ComfyCore;
  let simple: SimpleMode | undefined;
  try {
    const config = loadConfig();
    simple = config.mode === 'simple' ? (config.simple ?? {}) : undefined;
    core = createCore(config);
  } catch (err) {
    console.error(`${LOG} ${message(err)} - tools not registered`);
    return;
  }

  try {
    await core.refresh();
  } catch (err) {
    console.warn(
      `${LOG} ${message(err)}; ${core.cachedApps().length} workflows from the cache`,
    );
  }

  /** The workflow list the registered tool descriptions were built from. */
  let described: string | undefined;
  const ids = (): string =>
    core
      .cachedApps()
      .map((a) => a.id)
      .join(', ') || 'none yet';
  const summaries = (): string =>
    core
      .cachedApps()
      .map((a) => a.line)
      .join('\n') || 'none yet';
  const followApps = (): void => {
    if (described !== undefined && described !== summaries()) registerTools();
  };

  pi.registerCommand('comfy-install-workflows', {
    description: `Copy the bundled minimal workflows (Qwen-Image 2.1; FLUX.2 klein, deprecated) into ComfyUI workflows/${INSTALL_DIR}/ (never overwrites) and list missing model files`,
    handler: async (_args, ctx) => {
      try {
        const result = await core.install();
        followApps();
        const lines = [
          result.installed.length
            ? `Installed: ${result.installed.join(', ')}`
            : '',
          result.kept.length
            ? `Already there, left as they are: ${result.kept.join(', ')}`
            : '',
          ...result.missing.map(
            (m) =>
              `Missing model: ${m.name} -> ComfyUI/models/${m.directory}/ (${m.url})`,
          ),
        ];
        ctx.ui.notify(
          lines.filter(Boolean).join('\n'),
          result.missing.length ? 'warning' : 'info',
        );
      } catch (err) {
        ctx.ui.notify(message(err), 'error');
      }
    },
  });

  const generate = async (
    req: GenerateRequest,
    signal: AbortSignal | undefined,
    onUpdate: UpdateCallback | undefined,
    cwd: string,
  ): Promise<GenerateResult> => {
    try {
      const outcome = await core.generate(req, {
        cwd,
        signal,
        onProgress: (p) =>
          onUpdate?.({
            content: [{ type: 'text', text: `Generating... ${p.seconds} s` }],
            details: { files: [], seeds: {}, seconds: p.seconds },
          }),
      });
      // Paths only: an image in the result costs tokens on every later turn,
      // and the model can read the file when it needs to look.
      return {
        content: [{ type: 'text', text: resultText(outcome) }],
        details: {
          files: outcome.files,
          seeds: outcome.seeds,
          seconds: outcome.seconds,
        },
      };
    } finally {
      followApps();
    }
  };

  const registerFullTools = (): void => {
    described = summaries();
    pi.registerTool({
      name: 'comfy_workflow_inputs',
      label: 'ComfyUI workflows',
      promptSnippet: 'List ComfyUI image workflows and their params',
      description:
        'Lists the ComfyUI image workflows and the params each one accepts (name: type or choices (= default, or random each run)). ' +
        'Call it before comfy_generate to see the param names. ' +
        `Workflows: ${ids()}.`,
      parameters: Type.Object({
        workflow: Type.Optional(
          Type.String({ description: 'Workflow name; omit to list all' }),
        ),
        verbose: Type.Optional(
          Type.Boolean({
            description: 'Also show node titles, full keys and every choice',
          }),
        ),
      }),
      async execute(
        _toolCallId,
        params: { workflow?: string; verbose?: boolean },
      ) {
        const text = await core.describe(params.workflow, params.verbose);
        followApps();
        return {
          content: [{ type: 'text', text }],
          details: { count: core.cachedApps().length },
        };
      },
    });

    pi.registerTool({
      name: 'comfy_generate',
      label: 'ComfyUI generate',
      promptSnippet: 'Generate or edit images with a ComfyUI workflow',
      promptGuidelines: [
        'Call comfy_workflow_inputs before comfy_generate when the param names of a workflow are not known yet.',
        'After comfy_generate, use read on a saved file only when you need to look at the image.',
      ],
      // ComfyUI runs one job at a time; concurrent calls would spend their timeout in its queue.
      executionMode: 'sequential',
      description:
        'Generates images with a ComfyUI workflow, saves them in the project under .pi/images/ and returns their paths. ' +
        'Example: {"workflow":"<name>","prompt":"a red fox in snow, watercolor","params":{"seed":42}}. ' +
        'Param names are exactly as listed below; unset params keep the workflow defaults; ' +
        'a wrong value is answered with the allowed ones. For image-to-image pass input files in "images". ' +
        'comfy_workflow_inputs shows choices, ranges and defaults.\n' +
        `Workflows:\n${summaries()}`,
      parameters: Type.Object({
        workflow: Type.String({ description: 'Workflow name' }),
        prompt: Type.Optional(
          Type.String({
            description: 'What to generate, or the edit instruction',
          }),
        ),
        images: Type.Optional(
          Type.Array(Type.String(), {
            description:
              'Input image files (paths relative to the project; png, jpg, webp or gif), in the order the workflow takes them',
          }),
        ),
        params: Type.Optional(
          Type.Record(
            Type.String(),
            Type.Union([Type.String(), Type.Number(), Type.Boolean()]),
            {
              description:
                'Workflow params by name, e.g. {"seed": 42, "steps": 8}',
            },
          ),
        ),
      }),
      execute: (_toolCallId, params: GenerateParams, signal, onUpdate, ctx) =>
        generate(
          {
            app: params.workflow,
            prompt: params.prompt,
            images: params.images,
            params: params.params,
          },
          signal,
          onUpdate,
          ctx.cwd,
        ),
    });
  };

  const registerSimpleTool = (mode: SimpleMode): void => {
    described = summaries();
    pi.registerTool({
      name: 'generate_image',
      label: 'Generate image',
      promptSnippet: 'Generate an image, or edit an image file',
      promptGuidelines: [
        'Use generate_image once per requested image; use read on a saved file only when you need to look at it.',
      ],
      executionMode: 'sequential',
      description:
        'Generates an image and returns the path of the saved file. ' +
        'To create: {"prompt":"a red fox in snow, watercolor"}. ' +
        'To edit: {"prompt":"make it winter","image":"photo.png"}, where prompt says only what to change.',
      parameters: Type.Object({
        prompt: Type.String({
          description: 'What to generate, or the edit instruction',
        }),
        image: Type.Optional(
          Type.String({ description: 'Image file to edit; omit to create' }),
        ),
      }),
      execute: (
        _toolCallId,
        params: { prompt: string; image?: string },
        signal,
        onUpdate,
        ctx,
      ) => {
        const app = params.image ? mode.edit : mode.text;
        if (!app) {
          throw new Error(
            `Stop. Tell the user: no workflow is set for ${params.image ? 'editing' : 'creating'} images; run /comfy-simple.`,
          );
        }
        return generate(
          {
            app,
            prompt: params.prompt,
            images: params.image ? [params.image] : [],
          },
          signal,
          onUpdate,
          ctx.cwd,
        );
      },
    });
  };

  pi.registerCommand('comfy-simple', {
    description:
      'Give the agent one simple image tool: pick a workflow for creating and one for editing. "/comfy-simple off" brings the full tools back',
    handler: async (args, ctx) => {
      try {
        if (args.trim() === 'off') {
          saveConfig({ mode: 'full' });
          ctx.ui.notify('Simple mode off. Run /reload to apply.', 'info');
          return;
        }
        const none = '(none)';
        const names = [
          none,
          ...(await core.apps())
            .filter((a) => !a.missing.length)
            .map((a) => a.id),
        ];
        const pick = async (title: string): Promise<string | undefined> => {
          const choice = await ctx.ui.select(title, names);
          return choice === none ? undefined : choice;
        };
        const text = await pick('Workflow for creating images');
        const edit = await pick('Workflow for editing images');
        if (!text && !edit) {
          ctx.ui.notify('Nothing picked, nothing changed.', 'info');
          return;
        }
        saveConfig({
          mode: 'simple',
          simple: { ...(text ? { text } : {}), ...(edit ? { edit } : {}) },
        });
        ctx.ui.notify('Simple mode on. Run /reload to apply.', 'info');
      } catch (err) {
        ctx.ui.notify(message(err), 'error');
      }
    },
  });

  const registerTools = simple
    ? (): void => registerSimpleTool(simple)
    : registerFullTools;
  registerTools();
}
