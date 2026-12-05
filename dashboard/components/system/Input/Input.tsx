'use client';

import { useInFieldEditor } from '../foundations/fieldEditor';
import '../tokens/tokens.css';
import { useId, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, InputHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, hintUnlessOwnId, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { Field } from '../Field/Field';
import { chain, useCommitDraft } from '../Field/commitDraft';
import { Presence } from '../motion';
import { deprecated } from '../vocabulary';
import { BARE_FIELD_CLASS, BARE_FIELD_ERROR_CLASS } from './fieldLook';

/**
 * design system Input (Figma: design system > Inputs > Input, and Input / Box / Label inside).
 *
 * - `layout="default"`: label above a 40px field (radius md, 10/12 padding, P sm text).
 * - `layout="labelInside"`: a 56px field whose label sits inside and floats up once the field is
 *   focused or filled (radius 3xl, 8/16 padding, P md text). `leadingAddon` puts a box at its start,
 *   the Figma "Country" picker.
 * - `background="primary"` for a field on the darker base layer (white field), `"base"` for a field
 *   on a white surface (grey field).
 *
 * States follow Figma: hover (lighter edge + small shadow), focused (indigo edge + focus ring, which
 * hover never replaces), filled (tiny shadow), disabled (no fill), error (red edge + red ring in every
 * state, a product decision: Figma draws the ring only when focused) and a red helper line.
 * `data-preview="hover" | "focus"` on the input pins a state for the preview page only.
 *
 * - `variant="bare"`: the field inside a row (a FieldRow control, an editor grid cell): the input
 *   element alone, 14px corner, P sm, no label column unless one is given (see fieldLook.ts).
 * - `onClear`: a small clear button at the end while the field holds text.
 * - `saves`: what is typed is saved when the field is left (autosave); Assistant fills it as an update.
 */
export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** `field` (default): the Figma field with its frame. `bare`: the field inside a row. */
  variant?: 'field' | 'bare';
  layout?: 'default' | 'labelInside';
  /** Use the larger radius on an inset-label field next to rounded controls. */
  shape?: 'default' | 'rounded';
  background?: 'primary' | 'base';
  /** Visible name above the field (inside it for `labelInside`). A hidden name is `aria-label`. */
  label?: ReactNode;
  /** The line under the field. */
  description?: ReactNode;
  /** @deprecated Use `description`. */
  helperText?: ReactNode;
  /** `true` marks the field invalid; a string is also shown as the helper line, in red. */
  error?: boolean | ReactNode;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  /** An action button inside the field frame, after its text and glyph (field variant only). */
  trailingAction?: ReactNode;
  /** Short text at the end of the field (Figma: Add-on), e.g. a unit or domain. */
  addOn?: ReactNode;
  /** A box at the start of a labelInside field (Figma: Country): a flag + chevron, a prefix picker. */
  leadingAddon?: ReactNode;
  /** Fallback field height in px, only where the Figma height does not fit. */
  customHeight?: number;
  /** Classes for the outer column (label + field + helper), e.g. a width. */
  containerClassName?: string;
  /** Shows a clear button at the end while the field holds text (not on `bare`). */
  onClear?: () => void;
  clearLabel?: string;
  /** The typed text is saved when the field is left (autosave): Assistant's fill is an `update`. */
  saves?: boolean;
  /** @deprecated Use `saves`. */
  aiSaves?: boolean;
  /** How the field describes itself to Assistant; `false` to opt out. Secrets are detected and sealed. */
  ai?: AiHint;
  /**
   * Saves when the field is left: the field keeps its own draft from `value` (the saved text) and
   * calls this with the trimmed text if it changed. Enter saves; Escape puts the saved text back.
   * Assistant describes it as an autosaving field.
   */
  onCommit?: (next: string) => void;
  ref?: Ref<HTMLInputElement>;
}

const ClearGlyph = () => (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3">
    <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export function Input({
  variant: variantProp,
  layout = 'default',
  shape = 'default',
  background = 'primary',
  label,
  description,
  helperText,
  error,
  leadingIcon,
  trailingIcon,
  trailingAction,
  addOn,
  leadingAddon,
  customHeight,
  containerClassName,
  onClear,
  clearLabel = 'Clear',
  saves,
  aiSaves,
  className,
  ai,
  id,
  value: valueProp,
  defaultValue,
  onChange: onChangeProp,
  onCommit,
  disabled,
  placeholder,
  type = 'text',
  ref,
  style,
  ...restProps
}: InputProps) {
  // Inside an editing FieldRow the row draws the ring: the field takes its bare look unless told otherwise.
  // onCommit: the field edits its own draft of the saved value and saves it when it is left.
  const commit = useCommitDraft(onCommit ? String(valueProp ?? '') : undefined, onCommit, false);
  const value = commit ? commit.value : valueProp;
  const onChange = commit ? commit.onChange : onChangeProp;
  const rest = commit
    ? { ...restProps, onFocus: chain(restProps.onFocus, commit.onFocus), onBlur: chain(restProps.onBlur, commit.onBlur), onKeyDown: chain(restProps.onKeyDown, commit.onKeyDown) }
    : restProps;
  const inFieldEditor = useInFieldEditor();
  const variant = variantProp ?? (inFieldEditor ? 'bare' : 'field');
  if (helperText !== undefined) deprecated('Input', 'helperText', 'description');
  if (aiSaves !== undefined) deprecated('Input', 'aiSaves', 'saves');
  const helper = description ?? helperText;
  const autosaves = saves ?? aiSaves ?? !!onCommit;
  const autoId = useId();
  const inputId = id ?? `ds-input-${autoId}`;
  const helperId = `${inputId}-help`;
  const [ownValue, setOwnValue] = useState(() => String(defaultValue ?? ''));
  const current = value !== undefined && value !== null ? String(value) : ownValue;
  const filled = current !== '';
  const labelText = typeof label === 'string' ? label : undefined;

  const aiBinding = useAiPrimitive<HTMLInputElement>(
    {
      primitive: autosaves ? 'editable' : 'input',
      label: labelText || placeholder,
      ariaLabel: rest['aria-label'],
      placeholder,
      inputType: type,
      autoComplete: rest.autoComplete,
      name: rest.name,
      disabled,
      filled,
      anchorBy: id ? 'attribute' : undefined,
    },
    hintUnlessOwnId(ai, undefined)
  );
  const local = useRef<HTMLInputElement>(null);
  const inputRef = useMergedRef(useMergedRef(ref, local), aiRef(aiBinding));

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (value === undefined) setOwnValue(e.target.value);
    onChange?.(e);
  };

  const inside = layout === 'labelInside';
  const invalid = !!error;
  const describedBy = helper || typeof error === 'string' ? helperId : undefined;

  if (variant === 'bare') {
    const bare = (
      <input
        id={inputId}
        type={type}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        onChange={handleChange}
        disabled={disabled}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        ref={inputRef}
        style={customHeight !== undefined ? { height: customHeight, ...style } : style}
        data-ds-component="Input"
        data-variant="bare"
        {...rest}
        {...aiAnchor(aiBinding.props)}
        onFocus={withAiFocus(rest.onFocus, aiBinding.props)}
        className={cn(BARE_FIELD_CLASS, invalid && BARE_FIELD_ERROR_CLASS, className)}
      />
    );
    if (label === undefined && helper === undefined && typeof error !== 'string') return bare;
    return (
      <Field label={label} htmlFor={inputId} description={helper} error={error} helperId={helperId} className={containerClassName}>
        {bare}
      </Field>
    );
  }

  const frameStyle: CSSProperties | undefined = customHeight !== undefined ? { height: customHeight } : undefined;

  const frame = (
    <div
      data-ds-component="Input"
      data-filled={filled || undefined}
      style={frameStyle}
      className={cn(
        'group/field relative flex w-full items-center border transition-[border-color,box-shadow,background-color] duration-150',
        inside ? 'h-14 gap-3 rounded-[var(--ds-radius-3xl)] py-2 pr-4' : 'h-10 gap-2 rounded-[var(--ds-radius-md)] px-3 py-2.5',
        inside && (leadingAddon ? 'pl-2' : 'pl-4'),
        inside && shape === 'rounded' && 'rounded-[var(--ds-radius-7xl)]',
        background === 'primary'
          ? 'bg-[var(--ds-bg-surface-default-1)] border-[color:var(--ds-stroke-default-accent-primary)]'
          : 'bg-[var(--ds-bg-surface-gray-fill-quaternary)] border-[color:var(--ds-stroke-default-accent-tertiary)]',
        // Filled
        // Filled shows a small shadow only while not focused, so the focus ring wins while typing.
        '[&[data-filled=true]:not(:focus-within):not(:has([data-preview=focus]))]:[box-shadow:var(--sys-shadow-card)]',
        // Hover
        // Hover never overrides the focus ring of a field being typed in.
        '[&:hover:not(:focus-within):not(:has([data-preview=focus]))]:border-[color:var(--ds-stroke-default-accent-tertiary)] [&:hover:not(:focus-within):not(:has([data-preview=focus]))]:[box-shadow:var(--sys-shadow-card)]',
        'has-[[data-preview=hover]]:border-[color:var(--ds-stroke-default-accent-tertiary)] has-[[data-preview=hover]]:[box-shadow:var(--sys-shadow-card)]',
        // Focused / typing
        'focus-within:border-[color:var(--ds-stroke-indigo-solid-primary)] focus-within:[box-shadow:var(--ds-shadow-focus-primary)]',
        'has-[[data-preview=focus]]:border-[color:var(--ds-stroke-indigo-solid-primary)] has-[[data-preview=focus]]:[box-shadow:var(--ds-shadow-focus-primary)]',
        inside && 'focus-within:border-[1.6px] has-[[data-preview=focus]]:border-[1.6px]',
        // Error wins over hover and focus colours
        invalid &&
          // Every error state carries the red ring, resting or focused (product decision 2026-11-19; Figma draws it only when focused).
          '!border-[color:var(--ds-stroke-error-solid-primary)] ![box-shadow:var(--ds-shadow-focus-error)]',
        // Disabled
        disabled && '!bg-transparent !border-[color:var(--ds-stroke-default-accent-secondary)] !shadow-none cursor-not-allowed',
        className
      )}
    >
      {inside && leadingAddon && (
        <div className="flex h-10 shrink-0 items-center gap-1 rounded-[var(--ds-radius-lg)] bg-[var(--ds-bg-surface-gray-fill-quaternary)] p-2 text-[var(--ds-text-default-tertiary)] [&_svg]:size-5">
          {leadingAddon}
        </div>
      )}
      {leadingIcon && (
        <span className={cn('flex shrink-0 text-[var(--ds-text-default-tertiary)]', inside ? '[&_svg]:size-6' : '[&_svg]:size-5')}>
          {leadingIcon}
        </span>
      )}
      <div className="relative flex min-w-0 flex-1 flex-col justify-center self-stretch">
        {inside && label !== undefined && (
          <label
            htmlFor={inputId}
            className={cn(
              'pointer-events-none truncate text-[var(--ds-text-default-tertiary)] transition-all duration-150',
              filled
                ? 'text-[length:var(--ds-text-p-xs-size)] leading-[var(--ds-text-p-xs-line)]'
                : [
                    'absolute inset-x-0 top-1/2 -translate-y-1/2 text-[length:var(--ds-text-p-md-size)] leading-[var(--ds-text-p-md-line)]',
                    'group-focus-within/field:static group-focus-within/field:translate-y-0 group-focus-within/field:text-[length:var(--ds-text-p-xs-size)] group-focus-within/field:leading-[var(--ds-text-p-xs-line)]',
                    'group-has-[[data-preview=focus]]/field:static group-has-[[data-preview=focus]]/field:translate-y-0 group-has-[[data-preview=focus]]/field:text-[length:var(--ds-text-p-xs-size)] group-has-[[data-preview=focus]]/field:leading-[var(--ds-text-p-xs-line)]',
                  ]
            )}
          >
            {label}
          </label>
        )}
        <input
          id={inputId}
          type={type}
          value={value}
          defaultValue={value === undefined ? defaultValue : undefined}
          onChange={handleChange}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          ref={inputRef}
          style={style}
          {...rest}
          {...aiAnchor(aiBinding.props)}
          onFocus={withAiFocus(rest.onFocus, aiBinding.props)}
          className={cn(
            'w-full min-w-0 bg-transparent outline-none',
            'text-[var(--ds-text-default-primary)] placeholder:text-[var(--ds-text-default-tertiary)]',
            'disabled:cursor-not-allowed disabled:text-[var(--ds-text-default-quaternary)] disabled:placeholder:text-[var(--ds-text-default-quaternary)]',
            inside ? 'ds-text-p-md' : 'ds-text-p-sm',
            // The empty input still covers the label's hit area before the label floats up.
            inside && label !== undefined && !filled &&
              'absolute inset-0 h-full placeholder:opacity-0 focus:placeholder:opacity-100 group-focus-within/field:static group-focus-within/field:h-auto group-has-[[data-preview=focus]]/field:static group-has-[[data-preview=focus]]/field:h-auto'
          )}
        />
      </div>
      {onClear && (
        <Presence show={filled && !disabled} preset="grow" className="flex shrink-0">
          <button
            type="button"
            aria-label={clearLabel}
            onClick={() => {
              if (value === undefined) {
                setOwnValue('');
                if (local.current) local.current.value = '';
              }
              onClear();
              local.current?.focus();
            }}
            className="flex size-6 shrink-0 items-center justify-center rounded-full text-[var(--ds-text-default-tertiary)] outline-none hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-[var(--ds-text-default-primary)] focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]"
          >
            <ClearGlyph />
          </button>
        </Presence>
      )}
      {(addOn || trailingIcon || trailingAction) && (
        <div className="flex shrink-0 items-center gap-1">
          {addOn && <span className="ds-text-p-sm text-[var(--ds-text-default-tertiary)]">{addOn}</span>}
          {trailingIcon && <span className="flex text-[var(--ds-text-default-tertiary)] [&_svg]:size-5">{trailingIcon}</span>}
          {trailingAction}
        </div>
      )}
    </div>
  );

  return (
    <Field
      label={inside ? undefined : label}
      htmlFor={inputId}
      description={helper}
      error={error}
      helperSize={inside ? 'xs' : 'sm'}
      helperId={helperId}
      className={containerClassName}
    >
      {frame}
    </Field>
  );
}
