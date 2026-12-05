import '../tokens/tokens.css';
import type { AiPrimitiveSpec } from '@/lib/ai';

/*
  The bare field: a field that sits inside a row (a FieldRow's control, a cell of an editor grid, a
  condition builder line) rather than under its own label. 14px corner, P sm, the stroke tokens, an
  indigo edge while typing, faded when disabled. It is `Input variant="bare"` and
  `Textarea variant="bare"`; the products app's FIELD_CLASS is this same string.

  Exactly the look FIELD_CLASS had (`ds-p-sm-regular w-full rounded-xl border border-stroke-secondary
  bg-bg-solid-primary px-3 py-2 text-text-primary outline-none placeholder:text-text-quaternary
  focus:border-primary-shades-base disabled:cursor-not-allowed disabled:opacity-60`): the type is the
  system P sm style with the 0.1px tracking `ds-p-sm-regular` carried, set through the style's own
  token so a caller's `ds-text-p-xs` still wins.
*/
export const BARE_FIELD_CLASS =
  'ds-text-p-sm font-normal [--ds-text-p-sm-tracking:0.1px] w-full rounded-xl border border-stroke-secondary bg-bg-solid-primary px-3 py-2 text-text-primary outline-none placeholder:text-text-quaternary focus:border-primary-shades-base disabled:cursor-not-allowed disabled:opacity-60';

/** The bare field's invalid edge (the products editors' ERROR). */
export const BARE_FIELD_ERROR_CLASS = 'border-red-shades-base';

/**
 * How a field describes itself to Assistant. `saves`: what is typed is written when the field is left
 * (autosave), so her fill is an `update` (primitive `editable`), not a `view`.
 */
export function fieldAiSpec(
  props: {
    'aria-label'?: string;
    placeholder?: string;
    name?: string;
    autoComplete?: string;
    disabled?: boolean;
    id?: string;
    value?: unknown;
    defaultValue?: unknown;
    title?: string;
  },
  options: { label?: string; saves?: boolean; inputType?: string }
): AiPrimitiveSpec {
  const value = props.value ?? props.defaultValue;
  return {
    primitive: options.saves ? 'editable' : 'input',
    anchorBy: props.id ? 'attribute' : undefined,
    ariaLabel: props['aria-label'],
    title: props.title,
    label: options.label ?? props.placeholder,
    placeholder: props.placeholder,
    inputType: options.inputType,
    name: props.name,
    autoComplete: props.autoComplete,
    elementId: props.id,
    disabled: !!props.disabled,
    filled: value !== undefined && value !== null && String(value) !== '',
  };
}
