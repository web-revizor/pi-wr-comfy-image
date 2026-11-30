/**
 * pi extension: image generation with the user's ComfyUI App Mode workflows.
 * Two tiers the user picks with `/comfy-mode`: `generate_image` (simple) or
 * `comfy_workflow_inputs` + `comfy_generate` (full). Both are registered at start, the
 * configured one active, and switched without `/reload`; codemode scripts reach them in the
 * `comfy` namespace.
 */
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { type Config, createCore, loadConfig } from '../core/index.js';
import { registerCommands } from './commands.js';
import { plain } from './plain.js';
import { activateTier } from './tiers.js';
import { fullTools, simpleTool, type ToolDeps } from './tools.js';

const LOG = '[wr-comfy-image]';

function message(err: unknown): string {
  return plain(err instanceof Error ? err.message : String(err));
}

export default async function comfyImage(pi: ExtensionAPI): Promise<void> {
  let config: Config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(`${LOG} ${message(err)} - tools not registered`);
    return;
  }
  const core = createCore(config);
  try {
    await core.refresh();
  } catch (err) {
    console.warn(
      `${LOG} ${message(err)}; ${core.cachedApps().length} workflows from the cache`,
    );
  }

  /** What the registered tool descriptions and schemas were built from. */
  let registeredFor: string | undefined;
  const fingerprint = (): string =>
    JSON.stringify([core.cachedApps(), config.simple]);

  const register = (): void => {
    registeredFor = fingerprint();
    const deps: ToolDeps = { core, afterCall: follow };
    // Only the configured tier starts active; pi then also applies a tool list given with --tools.
    for (const tool of fullTools(deps)) {
      pi.registerTool({ ...tool, defaultActive: config.mode === 'full' });
    }
    pi.registerTool({
      ...simpleTool(deps, config.simple),
      defaultActive: config.mode === 'simple',
    });
  };
  const follow = (): void => {
    if (fingerprint() !== registeredFor) register();
  };

  register();
  registerCommands(pi, {
    core,
    getConfig: () => config,
    apply: (next) => {
      config = next;
      follow();
      return activateTier(pi, config.mode);
    },
  });
}
