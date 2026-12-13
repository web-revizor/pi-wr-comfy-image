import {
  findWidget,
  widgetSpecs,
  type WidgetKind,
  type WidgetSpec,
} from './comfy/objectInfo.js';
import { type ObjectInfo, type UiWorkflow } from './comfy/types.js';
import { savedNode } from './convert/toApiPrompt.js';
import { shortNames } from './names.js';

/** One input App Mode exposes, described for the agent and for validation. */
export interface AppInput {
  /** `<nodePath>.<widget>`, e.g. `118.value`. */
  key: string;
  /** Short unique name for tool calls: `mode`, `seed`, `cfg`. */
  name: string;
  /** The node title - users write these as instructions. */
  label: string;
  /** The node's class, like `LoadImage` or `UNETLoader`. */
  nodeType?: string;
  kind: WidgetKind | 'image';
  default: unknown;
  choices?: string[];
  min?: number;
  max?: number;
  /** Increment the widget accepts (`step` in object_info). */
  step?: number;
  /** Saved control mode of a seed-like value (`randomize`, `fixed`, …). */
  control?: string;
  /** A text widget that takes several lines. */
  multiline?: true;
  /** The hint App Mode shows under the field. */
  description?: string;
  /** Shown only while the dynamic combo `combo` has one of `options` (its saved value is `default`). */
  when?: InputCondition;
}

export interface InputCondition {
  /** Key of the dynamic combo, like `156.switch`. */
  combo: string;
  options: string[];
  default: unknown;
}

/**
 * The innermost dynamic combo that holds `widget` (`switch.photo`, `a.b.c`)
 * and the options that show it; `prefix` is the combo path walked so far.
 */
function conditionOf(
  specs: WidgetSpec[],
  widget: string,
  path: string,
  values: ReadonlyMap<string, unknown>,
  prefix = '',
): InputCondition | undefined {
  for (const parent of specs) {
    if (!parent.dynamic || !widget.startsWith(`${parent.name}.`)) continue;
    const rest = widget.slice(parent.name.length + 1);
    const first = rest.split('.')[0] ?? rest;
    if (rest.includes('.')) {
      const inner = conditionOf(
        Object.values(parent.dynamic).flat(),
        rest,
        path,
        values,
        `${prefix}${parent.name}.`,
      );
      if (inner) return inner;
    }
    const combo = `${prefix}${parent.name}`;
    return {
      combo: `${path}.${combo}`,
      options: Object.entries(parent.dynamic)
        .filter(([, children]) => children.some((c) => c.name === first))
        .map(([key]) => key),
      default: values.get(combo),
    };
  }
  return undefined;
}

/** Model files, by extension. */
export const MODEL_FILE = /\.(safetensors|ckpt|pt|pth|gguf|bin|onnx)$/i;

/**
 * The node path of an App Mode input. A dynamic combo's field is stored as
 * `<workflowId>:<nodeId>:<widget>` instead of the plain node id.
 */
function nodePath(rawId: string, widget: string, workflowId?: string): string {
  const prefix = `${workflowId}:`;
  const suffix = `:${widget}`;
  return workflowId && rawId.startsWith(prefix) && rawId.endsWith(suffix)
    ? rawId.slice(prefix.length, -suffix.length)
    : rawId;
}

/** App Mode inputs `appInputs` could not match, as `<id>.<widget>`. */
export function unresolvedInputs(
  workflow: UiWorkflow,
  inputs: AppInput[],
): string[] {
  const keys = new Set(inputs.map((i) => i.key));
  return (workflow.extra?.linearData?.inputs ?? [])
    .filter(
      ([id, widget]) =>
        !keys.has(`${nodePath(String(id), widget, workflow.id)}.${widget}`),
    )
    .map(([id, widget]) => `${id}.${widget}`);
}

/** Inputs App Mode exposes, in its order. Inputs that no longer resolve are skipped. */
export function appInputs(workflow: UiWorkflow, info: ObjectInfo): AppInput[] {
  const linear = workflow.extra?.linearData?.inputs ?? [];
  const inputs: AppInput[] = [];
  for (const [rawId, widget, extra] of linear) {
    const path = nodePath(String(rawId), widget, workflow.id);
    const saved = savedNode(workflow, info, path);
    if (!saved) continue;
    const { node, values, controls } = saved;
    const spec = findWidget(widgetSpecs(info, node.type), widget, values);
    const value = values.get(widget) ?? spec?.default;
    if (!spec && value === undefined) continue;
    const input: AppInput = {
      key: `${path}.${widget}`,
      name: '',
      label: node.title ?? node.type,
      nodeType: node.type,
      kind: spec?.upload ? 'image' : (spec?.kind ?? kindOf(value)),
      default: value,
    };
    const choices =
      node.type === 'CustomCombo' && widget === 'choice'
        ? customComboOptions(node.widgets_values)
        : spec?.choices;
    if (choices?.length && input.kind !== 'image') input.choices = choices;
    if (spec?.min !== undefined) input.min = spec.min;
    if (spec?.max !== undefined) input.max = spec.max;
    if (spec?.step !== undefined) input.step = spec.step;
    const control = controls.get(widget);
    if (control) input.control = control;
    if (spec?.multiline) input.multiline = true;
    const description = (extra as { description?: unknown } | undefined)
      ?.description;
    if (typeof description === 'string' && description.trim())
      input.description = description.trim();
    const when = conditionOf(
      widgetSpecs(info, node.type),
      widget,
      path,
      values,
    );
    if (when) input.when = when;
    inputs.push(input);
  }
  const names = shortNames(
    inputs.map((i) => ({
      key: i.key,
      label: i.label,
      widget: widgetOf(i.key),
    })),
  );
  inputs.forEach((i, n) => (i.name = names[n] ?? i.key));
  return inputs;
}

export function widgetOf(key: string): string {
  return key.slice(key.indexOf('.') + 1);
}

function kindOf(value: unknown): WidgetKind {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number')
    return Number.isInteger(value) ? 'int' : 'float';
  return 'string';
}

function customComboOptions(wv: unknown): string[] {
  return Array.isArray(wv)
    ? wv
        .slice(2)
        .map(String)
        .filter((o) => o !== '')
    : [];
}

/** The text input the prompt goes to: the first multi-line string App Mode exposes. */
export function promptInput(
  inputs: AppInput[],
  workflow: UiWorkflow,
  info: ObjectInfo,
): AppInput | undefined {
  return inputs.find((i) => {
    if (i.kind !== 'string') return false;
    const [path = ''] = i.key.split('.');
    const saved = savedNode(workflow, info, path);
    const spec = saved
      ? findWidget(
          widgetSpecs(info, saved.node.type),
          widgetOf(i.key),
          saved.values,
        )
      : undefined;
    return spec?.multiline ?? false;
  });
}

/** One line per workflow for the tool description: what it takes, param names only. */
export function summaryLine(
  id: string,
  inputs: AppInput[],
  prompt: AppInput | undefined,
  missing: string[] = [],
): string {
  const parts: string[] = [];
  if (prompt) parts.push('prompt');
  const images = inputs.filter((i) => i.kind === 'image').length;
  if (images) parts.push(`${images} image${images > 1 ? 's' : ''}`);
  const params = inputs
    .filter((i) => i !== prompt && i.kind !== 'image' && !isFileInput(i))
    .map((i) => i.name);
  const head = parts.join(', ');
  const tail = params.length ? `params: ${params.join(', ')}` : '';
  const flag = missing.length ? ` [missing: ${missing.join(', ')}]` : '';
  return `${id}${flag}: ${[head, tail].filter(Boolean).join('; ') || 'no inputs'}`;
}

/** A choice without its explanation: "t2i — from scratch" -> "t2i". */
export function shortChoice(choice: string): string {
  return (choice.split(/\s+[—–-]\s+|\s+\(/)[0] ?? choice).trim();
}

/** Short forms of the choices when they stay distinct, the choices otherwise. */
export function displayChoices(choices: string[]): string[] {
  const short = choices.map(shortChoice);
  return new Set(short).size === short.length ? short : choices;
}

const MAX_LISTED_CHOICES = 12;

/** A combo of model files: listing them only buries the useful inputs. */
function isFileInput(input: AppInput): boolean {
  return input.choices?.some((c) => MODEL_FILE.test(c)) ?? false;
}

/** Compact description of a workflow's inputs, for the `comfy_workflow_inputs` tool. */
export function describeInputs(
  id: string,
  inputs: AppInput[],
  prompt: AppInput | undefined,
  verbose = false,
  notes: { missing?: string[]; unresolved?: string[] } = {},
): string {
  const lines = [id];
  if (notes.missing?.length) {
    lines.push(
      `  missing: ${notes.missing.join(', ')} (install it, or pass another file if a param selects it)`,
    );
  }
  if (notes.unresolved?.length) {
    lines.push(`  not usable from pi: ${notes.unresolved.join(', ')}`);
  }
  if (prompt) lines.push('  prompt: text');
  const images = inputs.filter((i) => i.kind === 'image');
  if (images.length) {
    lines.push(
      `  images: ${images.length} (${images.map((i) => i.name).join(', ')})`,
    );
  }
  const hidden = verbose ? [] : inputs.filter(isFileInput);
  for (const i of inputs) {
    if (i === prompt || i.kind === 'image' || hidden.includes(i)) continue;
    let type: string;
    if (i.choices) {
      const shown = displayChoices(i.choices);
      type =
        shown.length > MAX_LISTED_CHOICES && !verbose
          ? `one of ${shown.length} choices`
          : shown.map((c) => JSON.stringify(c)).join(' | ');
    } else {
      type = `${i.kind}${range(i)}`;
    }
    const current =
      i.control === 'randomize'
        ? 'random each run'
        : `= ${JSON.stringify(i.choices ? shortChoice(String(i.default)) : i.default)}`;
    const label = verbose ? `  # ${i.label} [${i.key}]` : '';
    lines.push(`  ${i.name}: ${type} (${current})${label}`);
  }
  if (hidden.length) {
    lines.push(
      `  (${hidden.length} model file param${hidden.length > 1 ? 's' : ''} not shown: leave as saved, or call with verbose)`,
    );
  }
  return lines.join('\n');
}

function range(i: AppInput): string {
  if (i.min === undefined && i.max === undefined) return '';
  const fmt = (n?: number): string =>
    n === undefined || Math.abs(n) > 1e15 ? '' : String(n);
  const text = `${fmt(i.min)}..${fmt(i.max)}`;
  return text === '..' ? '' : ` ${text}`;
}
