import { type AppInput } from './appInputs.js';

/**
 * The inputs App Mode shows for these values: an input inside a dynamic combo
 * only while the combo is shown and set to one of its options (the combo's
 * saved value when `values` has none).
 */
export function visibleInputs(
  inputs: AppInput[],
  values: ReadonlyMap<string, unknown>,
): AppInput[] {
  const byKey = new Map(inputs.map((i) => [i.key, i]));
  const shown = new Map<string, boolean>();
  const isShown = (input: AppInput): boolean => {
    const known = shown.get(input.key);
    if (known !== undefined) return known;
    let result = true;
    const when = input.when;
    if (when) {
      const combo = byKey.get(when.combo);
      const value = values.has(when.combo)
        ? values.get(when.combo)
        : (combo?.default ?? when.default);
      result =
        when.options.includes(String(value)) && (!combo || isShown(combo));
    }
    shown.set(input.key, result);
    return result;
  };
  return inputs.filter(isShown);
}
