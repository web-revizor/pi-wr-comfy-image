// Prints what the catalog marks as missing for every App Mode workflow on the running ComfyUI (the `[missing: …]`
// the tools show). Local only. Usage: tsx scripts/missing.ts > test-results/missing-<date>.txt
import { buildCatalog } from '../src/core/catalog.js';
import { ComfyClient } from '../src/core/comfy/client.js';
import { loadConfig } from '../src/core/config.js';

const config = loadConfig();
const catalog = await buildCatalog(new ComfyClient(config.url), config);
for (const e of [...catalog.entries].sort((a, b) => a.id.localeCompare(b.id))) {
  console.log(`${e.id}: ${e.missing?.join(', ') ?? 'ok'}`);
}
