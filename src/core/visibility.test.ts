import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { appInputs } from './appInputs.js';
import { type ObjectInfo, type UiWorkflow } from './comfy/types.js';
import { info as baseInfo } from './testing/fixtures.js';
import { visibleInputs } from './visibility.js';

// Real panel definitions (see `_origin` in the file).
const panels = JSON.parse(
  readFileSync(new URL('./testing/wr-panels.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;
delete panels._origin;
const info = { ...baseInfo, ...panels } as ObjectInfo;

const WF = 'wf-panels';
const exposed = (node: number, widget: string, description?: string) => [
  `${WF}:${node}:${widget}`,
  widget,
  ...(description ? [{ description }] : []),
];

/** Saved values as the frontend stores them: plain widgets, the combo, then the selected option's children. */
function app(): UiWorkflow {
  return {
    id: WF,
    nodes: [
      {
        id: 156,
        type: 'WR_AppPanel_v3_i2i_t2i_mode',
        title: 'Mode: i2i / t2i / edit (switch panel)',
        widgets_values: [
          'in.png',
          30,
          'a prompt',
          'edit',
          'in.png',
          'make it red',
        ],
      },
      {
        id: 125,
        type: 'WR_AppPanel_v3_multi_asset_count',
        title: 'Assets: count (switch panel)',
        widgets_values: [
          'a1.png',
          true,
          false,
          'a2.png',
          true,
          false,
          'a3.png',
          true,
          false,
          'a4.png',
          true,
          false,
          'a5.png',
          false,
          false,
          '3',
          'a1.png',
          true,
          false,
          'a2.png',
          true,
          false,
          'a3.png',
          true,
          false,
        ],
      },
      {
        id: 169,
        type: 'WR_AppPanel_v3_i2i_t2i_adv',
        title: 'Advanced (rare settings)',
        widgets_values: ['clip.safetensors', 'vae.safetensors', 1, 'off'],
      },
    ],
    links: [],
    extra: {
      linearMode: true,
      linearData: {
        inputs: [
          ['156', 'switch', { description: 'i2i, t2i or edit' }],
          exposed(156, 'switch.photo', 'The photo to change.'),
          exposed(156, 'switch.denoise'),
          exposed(156, 'switch.prompt'),
          ['125', 'switch'],
          ...[1, 2, 3, 4, 5].flatMap((n) => [
            exposed(125, `switch.asset${n}`),
            exposed(125, `switch.bg${n}`),
          ]),
          ['169', 'advanced'],
          exposed(169, 'advanced.cfg'),
        ],
        outputs: [],
      },
    },
  } as unknown as UiWorkflow;
}

const keysOf = (values: Record<string, unknown> = {}) =>
  visibleInputs(appInputs(app(), info), new Map(Object.entries(values))).map(
    (i) => i.key,
  );

test('children of a dynamic combo carry the options that show them', () => {
  const inputs = appInputs(app(), info);
  const byKey = new Map(inputs.map((i) => [i.key, i]));
  assert.equal(byKey.get('156.switch')?.when, undefined);
  assert.deepEqual(byKey.get('156.switch.photo')?.when, {
    combo: '156.switch',
    options: ['i2i · auto prompt', 'i2i · manual prompt', 'edit'],
    default: 'edit',
  });
  assert.deepEqual(byKey.get('156.switch.prompt')?.when?.options, [
    'i2i · manual prompt',
    't2i',
    'edit',
  ]);
});

test('App Mode descriptions are kept', () => {
  const inputs = appInputs(app(), info);
  assert.equal(
    inputs.find((i) => i.key === '156.switch.photo')?.description,
    'The photo to change.',
  );
  assert.equal(
    inputs.find((i) => i.key === '156.switch.denoise')?.description,
    undefined,
  );
});

test('the saved option decides when no value is given', () => {
  const keys = keysOf();
  assert.ok(keys.includes('156.switch.photo'));
  assert.ok(keys.includes('156.switch.prompt'));
  assert.ok(!keys.includes('156.switch.denoise'));
});

test('t2i hides the photo and denoise, i2i shows them', () => {
  const t2i = keysOf({ '156.switch': 't2i' });
  assert.ok(!t2i.includes('156.switch.photo'));
  assert.ok(!t2i.includes('156.switch.denoise'));
  assert.ok(t2i.includes('156.switch.prompt'));
  const i2i = keysOf({ '156.switch': 'i2i · auto prompt' });
  assert.ok(i2i.includes('156.switch.photo'));
  assert.ok(i2i.includes('156.switch.denoise'));
  assert.ok(!i2i.includes('156.switch.prompt'));
});

test('the asset count shows exactly its slots', () => {
  const keys = keysOf({ '125.switch': '3' });
  for (const n of [1, 2, 3]) assert.ok(keys.includes(`125.switch.asset${n}`));
  for (const n of [4, 5]) {
    assert.ok(!keys.includes(`125.switch.asset${n}`));
    assert.ok(!keys.includes(`125.switch.bg${n}`));
  }
});

test('an advanced panel shows its fields only when on', () => {
  assert.ok(!keysOf().includes('169.advanced.cfg'));
  assert.ok(keysOf({ '169.advanced': 'on' }).includes('169.advanced.cfg'));
});

test('a child of a hidden combo is hidden even when its own option matches', () => {
  const inputs = [
    { key: '1.a', name: 'a', label: 'A', kind: 'combo' as const, default: 'x' },
    {
      key: '1.a.b',
      name: 'b',
      label: 'B',
      kind: 'combo' as const,
      default: 'y',
      when: { combo: '1.a', options: ['x'], default: 'x' },
    },
    {
      key: '1.a.b.c',
      name: 'c',
      label: 'C',
      kind: 'int' as const,
      default: 1,
      when: { combo: '1.a.b', options: ['y'], default: 'y' },
    },
  ];
  const visible = (values: Record<string, unknown>) =>
    visibleInputs(inputs, new Map(Object.entries(values))).map((i) => i.key);
  assert.deepEqual(visible({}), ['1.a', '1.a.b', '1.a.b.c']);
  assert.deepEqual(visible({ '1.a': 'z' }), ['1.a']);
});

test('inputs carry their node type and whether text is multiline', () => {
  const byKey = new Map(appInputs(app(), info).map((i) => [i.key, i]));
  assert.equal(
    byKey.get('156.switch.prompt')?.nodeType,
    'WR_AppPanel_v3_i2i_t2i_mode',
  );
  assert.equal(byKey.get('156.switch.prompt')?.multiline, true);
  assert.equal(byKey.get('169.advanced.cfg')?.multiline, undefined);
});
