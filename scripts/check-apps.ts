// Checks the App Mode image workflows on a running ComfyUI. Local only.
// Reports App Mode inputs that no longer resolve, saved list values the server
// does not offer (models not installed, renamed options) and param names or
// short choices ("i2i" of "i2i — repaint") that are not plain ASCII.
// Exit code 1 when anything is found.
// --size also prints what aspect_ratio / size can set in each app (information, not a problem).
// Usage: npx tsx scripts/check-apps.ts [--size] [workflow]
import { shortChoice } from '../src/core/appInputs.js';
import { buildCatalog } from '../src/core/catalog.js';
import { ComfyClient } from '../src/core/comfy/client.js';
import { inputSpec } from '../src/core/comfy/objectInfo.js';
import { loadConfig } from '../src/core/config.js';
import { toApiPrompt } from '../src/core/convert/toApiPrompt.js';
import { aspectRatios, sizeControls } from '../src/core/size.js';

const NON_ASCII = /[^\x20-\x7e]/;

const args = process.argv.slice(2);
const showSize = args.includes('--size');
const only = args.find((a) => !a.startsWith('--'));
const config = loadConfig();
const { entries, workflows, info } = await buildCatalog(
  new ComfyClient(config.url),
  config,
);
let problems = 0;
for (const e of entries) {
  if (only && e.id !== only) continue;
  const workflow = workflows.get(e.id);
  if (!workflow) continue;
  const found: string[] = [];
  for (const input of e.unresolved ?? [])
    found.push(`App Mode input ${input} does not resolve`);
  for (const i of e.inputs) {
    if (NON_ASCII.test(i.name)) found.push(`param name "${i.name}" (${i.key})`);
    for (const c of i.choices ?? []) {
      if (
        NON_ASCII.test(shortChoice(c)) &&
        !/\.(safetensors|gguf|ckpt|pt|pth)$/i.test(c)
      )
        found.push(`choice "${c}" of ${i.name}`);
    }
  }
  const prompt = toApiPrompt(workflow, info, new Map());
  for (const [id, node] of Object.entries(prompt)) {
    for (const [name, value] of Object.entries(node.inputs)) {
      if (typeof value !== 'string') continue;
      const [type, opts = {}] = inputSpec(info, node.class_type, name) ?? [];
      const list = Array.isArray(type)
        ? type
        : // An empty list is filled per node by the frontend (CustomCombo).
          Array.isArray(opts.options) &&
            opts.options.length > 0 &&
            opts.options.every((o) => typeof o === 'string')
          ? (opts.options as string[])
          : undefined;
      if (list && !list.includes(value)) {
        found.push(
          `#${id} ${node._meta?.title ?? node.class_type}: ${name} = "${value}" not offered by the server`,
        );
      }
    }
  }
  problems += found.length;
  console.log(`${e.id}: ${found.length ? '' : 'ok'}`);
  if (showSize) {
    const c = sizeControls(e.inputs);
    const ratios = aspectRatios(e.inputs);
    const size = c.pair
      ? `${c.pair.width.name} + ${c.pair.height.name}`
      : (c.size?.name ?? 'none');
    console.log(
      `  size: aspect_ratio ${ratios.length ? `${c.aspect?.name ?? 'pair'} [${ratios.join(', ')}]` : 'none'}; size ${size}`,
    );
  }
  for (const f of found) console.log(`  - ${f}`);
}
console.log(`${problems} problem(s)`);
process.exitCode = problems ? 1 : 0;
