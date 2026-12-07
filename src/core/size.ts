/**
 * `aspect_ratio` ("16:9") and `size` ("1K" | "2K" | "4K") turned into values for an app's own inputs: an aspect
 * combo with W:H choices, a `megapixels` / `long_side` number, or a width / height pair. Controls are recognised only
 * when exactly one input matches, so nothing is guessed.
 */
import { type AppInput, widgetOf } from './appInputs.js';
import { ParamsError } from './params.js';

export type SizeName = '1K' | '2K' | '4K';
export const SIZES: readonly SizeName[] = ['1K', '2K', '4K'];

const MEGAPIXELS: Record<SizeName, number> = { '1K': 1, '2K': 4, '4K': 16 };
const LONG_SIDE: Record<SizeName, number> = {
  '1K': 1024,
  '2K': 2048,
  '4K': 4096,
};
const RATIO = /^\s*(\d+)\s*:\s*(\d+)/;

export interface SizeControls {
  aspect?: AppInput;
  size?: AppInput;
  pair?: { width: AppInput; height: AppInput };
}

export interface ResolvedSize {
  /** Values by input name, to merge under the caller's own params. */
  values: Record<string, string | number>;
  notes: string[];
}

function ratioOf(text: string): [number, number] | undefined {
  const m = RATIO.exec(text);
  const w = Number(m?.[1]);
  const h = Number(m?.[2]);
  return m && w > 0 && h > 0 ? [w, h] : undefined;
}

const nodeOf = (input: AppInput): string =>
  input.key.slice(0, input.key.indexOf('.'));

/** The widget's own name; for a field of a dynamic combo ("resolution.megapixels") its last part. */
const fieldOf = (key: string): string => widgetOf(key).split('.').pop() ?? '';

function only(list: AppInput[]): AppInput | undefined {
  return list.length === 1 ? list[0] : undefined;
}

export function sizeControls(inputs: AppInput[]): SizeControls {
  const aspect = only(
    inputs.filter(
      (i) =>
        i.kind === 'combo' &&
        (i.choices ?? []).filter((c) => ratioOf(c)).length >= 2,
    ),
  );
  const size = only(
    inputs.filter((i) => {
      const w = fieldOf(i.key);
      return (
        (w === 'megapixels' && (i.kind === 'float' || i.kind === 'int')) ||
        (w === 'long_side' && i.kind === 'int')
      );
    }),
  );
  const ints = (name: string): AppInput[] =>
    inputs.filter((i) => i.kind === 'int' && widgetOf(i.key) === name);
  const width = only(ints('width'));
  const height = only(ints('height'));
  const pair =
    width && height && nodeOf(width) === nodeOf(height)
      ? { width, height }
      : undefined;
  return {
    ...(aspect ? { aspect } : {}),
    ...(size ? { size } : {}),
    ...(pair ? { pair } : {}),
  };
}

/** The ratios an app offers for `aspect_ratio`: its combo's, `any` for a width / height pair, none otherwise. */
export function aspectRatios(inputs: AppInput[]): string[] {
  const c = sizeControls(inputs);
  if (c.pair) return ['any'];
  return (c.aspect?.choices ?? []).flatMap((choice) => {
    const r = ratioOf(choice);
    return r ? [`${r[0]}:${r[1]}`] : [];
  });
}

export function hasSize(inputs: AppInput[]): boolean {
  const c = sizeControls(inputs);
  return Boolean(c.size ?? c.pair);
}

function decimals(step: number): number {
  const text = String(step);
  return text.includes('.') ? text.length - text.indexOf('.') - 1 : 0;
}

/** Rounds to the input's step and clamps to its range; a clamp is added to `notes`. */
function fit(
  input: AppInput,
  value: number,
  defaultStep: number,
  notes: string[],
): number {
  const step = input.step ?? defaultStep;
  let v = Number((Math.round(value / step) * step).toFixed(decimals(step)));
  if (input.max !== undefined && v > input.max) {
    v = input.max;
    notes.push(`${input.name} limited to ${v} by the workflow`);
  }
  if (input.min !== undefined && v < input.min) {
    v = input.min;
    notes.push(`${input.name} raised to ${v} by the workflow`);
  }
  return v;
}

export function resolveSize(
  inputs: AppInput[],
  req: { aspectRatio?: string; size?: string },
  explicit: ReadonlySet<string>,
): ResolvedSize {
  const values: Record<string, string | number> = {};
  const notes: string[] = [];
  const ratio =
    req.aspectRatio === undefined ? undefined : ratioOf(req.aspectRatio);
  if (
    req.aspectRatio !== undefined &&
    (!ratio || !/^\s*\d+\s*:\s*\d+\s*$/.test(req.aspectRatio))
  ) {
    throw new ParamsError(
      'aspect_ratio must be W:H in whole numbers, e.g. "16:9".',
    );
  }
  if (req.size !== undefined && !SIZES.includes(req.size as SizeName)) {
    throw new ParamsError('size must be 1K, 2K or 4K.');
  }
  const size = req.size as SizeName | undefined;
  const c = sizeControls(inputs);
  const takesImages = inputs.some((i) => i.kind === 'image');
  const missing = (
    what: 'aspect' | 'size',
    field: string,
    fixed: string,
  ): void => {
    if (!takesImages) {
      throw new ParamsError(
        `This workflow has a fixed ${fixed}; leave out ${field}.`,
      );
    }
    notes.push(`${what} follows the input image`);
  };

  if (c.pair) {
    const { width, height } = c.pair;
    if (
      !explicit.has(width.name) &&
      !explicit.has(height.name) &&
      (ratio || size)
    ) {
      const dw = Number(width.default) || 1024;
      const dh = Number(height.default) || 1024;
      const area = size ? LONG_SIDE[size] ** 2 : dw * dh;
      const [rw, rh] = ratio ?? [dw, dh];
      const w = Math.sqrt((area * rw) / rh);
      values[width.name] = fit(width, w, 8, notes);
      values[height.name] = fit(height, area / w, 8, notes);
    }
    return { values, notes };
  }

  if (ratio) {
    if (!c.aspect) missing('aspect', 'aspect_ratio', 'aspect ratio');
    else if (!explicit.has(c.aspect.name)) {
      const choice = (c.aspect.choices ?? []).find((ch) => {
        const r = ratioOf(ch);
        return r !== undefined && r[0] * ratio[1] === r[1] * ratio[0];
      });
      if (!choice) {
        throw new ParamsError(
          `This workflow offers these aspect ratios: ${aspectRatios(inputs).join(', ')}. Use one of them.`,
        );
      }
      values[c.aspect.name] = choice;
    }
  }
  if (size) {
    if (!c.size) missing('size', 'size', 'size');
    else if (!explicit.has(c.size.name)) {
      const mp = fieldOf(c.size.key) === 'megapixels';
      values[c.size.name] = fit(
        c.size,
        mp ? MEGAPIXELS[size] : LONG_SIDE[size],
        mp ? 0.1 : 8,
        notes,
      );
    }
  }
  return { values, notes };
}

/** Width and height from a PNG header; undefined for anything else. */
export function pngSize(
  data: Buffer,
): { width: number; height: number } | undefined {
  if (
    data.length < 24 ||
    data.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
    data.toString('ascii', 12, 16) !== 'IHDR'
  ) {
    return undefined;
  }
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}
