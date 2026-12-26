// Records src/core/testing/object-info-bundled.json from the running ComfyUI: GET /api/object_info, only the node types
// of workflows/*.app.json, with the model and image file lists (unet_name, clip_name, vae_name, lora_name, image) cut to the
// files those workflows name. Run it after adding a node type to a bundled workflow, then `yarn format`.
// Usage: node scripts/record-object-info.mjs   (COMFY_URL, default http://127.0.0.1:8188)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const base = process.env.COMFY_URL ?? 'http://127.0.0.1:8188';
const dir = path.resolve('workflows');
const out = path.resolve('src/core/testing/object-info-bundled.json');
const FILE_LISTS = ['unet_name', 'clip_name', 'vae_name', 'lora_name', 'image'];

const types = new Set();
const named = new Set();
for (const f of readdirSync(dir).filter((f) => f.endsWith('.app.json'))) {
  const wf = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
  for (const n of wf.nodes ?? []) {
    types.add(n.type);
    for (const v of Array.isArray(n.widgets_values) ? n.widgets_values : [])
      if (typeof v === 'string') named.add(v);
  }
}

const res = await fetch(`${base}/api/object_info`);
if (!res.ok) throw new Error(`GET /api/object_info: HTTP ${res.status}`);
const all = await res.json();
const stats = await (await fetch(`${base}/api/system_stats`)).json();

const info = {};
for (const type of [...types].sort()) {
  const def = all[type];
  if (!def) throw new Error(`node type ${type} is not on this ComfyUI`);
  for (const group of Object.values(def.input ?? {}))
    for (const [name, spec] of Object.entries(group))
      if (FILE_LISTS.includes(name) && Array.isArray(spec?.[0]))
        spec[0] = spec[0].filter((o) => named.has(o));
  info[type] = def;
}

const version = stats.system?.comfyui_version ?? '?';
const date = new Date().toISOString().slice(0, 10);
writeFileSync(
  out,
  `${JSON.stringify(
    {
      origin: `GET /api/object_info of ComfyUI ${version} (${date}), only the node types of workflows/*.app.json; model and image file lists cut to the files those workflows name`,
      info,
    },
    null,
    2,
  )}\n`,
);
console.log(
  `${Object.keys(info).length} node types -> ${path.relative(process.cwd(), out)}`,
);
