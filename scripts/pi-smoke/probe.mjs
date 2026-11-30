// Loaded next to the packed plugin by pi-smoke.mjs: `/smoke-tools` reports the tool set as a notify event.
export default function probe(pi) {
  pi.registerCommand('smoke-tools', {
    description: 'Report active and registered tools (pi-smoke)',
    handler: async (_args, ctx) => {
      const all = pi.getAllTools().map((t) => ({
        name: t.name,
        exposure: t.exposure,
        namespace: t.namespace?.name,
      }));
      ctx.ui.notify(
        `smoke-tools ${JSON.stringify({ active: pi.getActiveTools(), all })}`,
        'info',
      );
    },
  });
}
