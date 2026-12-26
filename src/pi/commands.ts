import type {
  ExtensionAPI,
  ExtensionCommandContext,
} from '@earendil-works/pi-coding-agent';
import { type Config, saveConfig, type Tier } from '../core/config.js';
import { type ComfyCore, INSTALL_DIR } from '../core/index.js';
import { plain } from './plain.js';

export interface CommandDeps {
  core: ComfyCore;
  getConfig: () => Config;
  /** Applies a changed config (saves nothing): re-registers and activates tools; false when pi kept them off. */
  apply: (config: Config) => boolean;
}

const SIMPLE_LABEL = 'Simple: one image tool, for small models';
const FULL_LABEL = 'Full: every workflow and param';
const NONE = '(none)';

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function pickApps(
  core: ComfyCore,
  ctx: ExtensionCommandContext,
): Promise<Config['simple']> {
  // Workflow ids come from ComfyUI: shown filtered, mapped back to the real id when picked.
  const ids = new Map<string, string>();
  for (const app of await core.apps()) {
    if (app.missing.length) continue;
    const shown = plain(app.id);
    let label = shown;
    for (let n = 2; ids.has(label) || label === NONE; n++)
      label = `${shown} (${n})`;
    ids.set(label, app.id);
  }
  const names = [NONE, ...ids.keys()];
  const pick = async (title: string): Promise<string | undefined> => {
    const choice = await ctx.ui.select(title, names);
    return choice === undefined ? undefined : ids.get(choice);
  };
  const text = await pick('Workflow for creating images');
  const edit = await pick('Workflow for editing images');
  if (!text && !edit) return undefined;
  return { ...(text ? { text } : {}), ...(edit ? { edit } : {}) };
}

export function registerCommands(pi: ExtensionAPI, deps: CommandDeps): void {
  const setTier = async (
    tier: Tier,
    ctx: ExtensionCommandContext,
    repick: boolean,
  ): Promise<void> => {
    const config = deps.getConfig();
    let simple = config.simple;
    if (tier === 'simple' && (repick || (!simple?.text && !simple?.edit))) {
      simple = await pickApps(deps.core, ctx);
      if (!simple) {
        ctx.ui.notify('Nothing picked, nothing changed.', 'info');
        return;
      }
    }
    saveConfig(tier === 'simple' ? { mode: tier, simple } : { mode: tier });
    const on = deps.apply({ ...config, mode: tier, simple });
    const name = tier === 'simple' ? 'Simple mode' : 'Full tools';
    ctx.ui.notify(
      on
        ? `${name} on.`
        : `${name} saved. This session was started with a tool list that leaves them out; they apply in a session started without it.`,
      on ? 'info' : 'warning',
    );
  };

  const run =
    (body: (args: string, ctx: ExtensionCommandContext) => Promise<void>) =>
    async (args: string, ctx: ExtensionCommandContext): Promise<void> => {
      try {
        await body(args.trim(), ctx);
      } catch (err) {
        ctx.ui.notify(plain(message(err)), 'error');
      }
    };

  pi.registerCommand('comfy-mode', {
    description:
      'Choose the image tools the agent gets: "simple" (one tool, for small models) or "full" (every workflow and param)',
    getArgumentCompletions: (prefix: string) =>
      ['simple', 'full']
        .filter((v) => v.startsWith(prefix))
        .map((v) => ({ value: v, label: v })),
    handler: run(async (args, ctx) => {
      let tier = args;
      if (!tier) {
        const choice = await ctx.ui.select('Image tools', [
          SIMPLE_LABEL,
          FULL_LABEL,
        ]);
        if (!choice) return;
        tier = choice === SIMPLE_LABEL ? 'simple' : 'full';
      }
      if (tier !== 'simple' && tier !== 'full') {
        ctx.ui.notify('Use /comfy-mode simple or /comfy-mode full.', 'warning');
        return;
      }
      await setTier(tier, ctx, false);
    }),
  });

  pi.registerCommand('comfy-simple', {
    description:
      'Pick a workflow for creating and one for editing images and give the agent one simple tool; "/comfy-simple off" brings the full tools back',
    handler: run(async (args, ctx) =>
      setTier(args === 'off' ? 'full' : 'simple', ctx, args !== 'off'),
    ),
  });

  pi.registerCommand('comfy-install-workflows', {
    description: `Copy the bundled minimal workflows (FLUX.3 klein, Ideogram 4.6, MOSS-Image, Qwen-Image 2.1; FLUX.2 klein, deprecated) into ComfyUI workflows/${INSTALL_DIR}/ (never overwrites) and list missing model files`,
    handler: run(async (_args, ctx) => {
      const result = await deps.core.install();
      deps.apply(deps.getConfig());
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
        plain(lines.filter(Boolean).join('\n')),
        result.missing.length ? 'warning' : 'info',
      );
    }),
  });
}
