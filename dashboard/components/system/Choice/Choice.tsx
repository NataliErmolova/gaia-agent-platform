'use client';

import '../tokens/tokens.css';
import { useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Presence } from '../motion';
import { booleanValue, useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { deprecated } from '../vocabulary';

/**
 * design system Form control (Figma: design system > Form control, Type Toggle / Checkbox / Radio, sizes sm /
 * md / lg, Default / Disabled, on / off, checkbox indeterminate). Each renders a real native control
 * (an <input> or a role="switch" button), so the keyboard, forms and Assistant's press behave as they
 * always do. Figma has no hover or focus states for these; a keyboard focus ring is added because a
 * control you can tab to must show where focus is. `data-preview="focus"` pins that ring for the
 * preview page only.
 *
 * Vocabulary: `checked` / `defaultChecked`, `onCheckedChange(checked)` (the raw `onChange` event is a
 * deprecated alias), `label` visible text next to the control (a hidden name is `aria-label`),
 * `description` the smaller line under it, `size` sm / md / lg.
 */
export type ChoiceSize = 'sm' | 'md' | 'lg';

interface ChoiceTextProps {
  /** Text next to the control; clicking it toggles the control. */
  label?: ReactNode;
  /** Smaller line under the label. */
  description?: ReactNode;
}

function ChoiceLayout({
  control,
  label,
  description,
  disabled,
  className,
}: ChoiceTextProps & { control: ReactNode; disabled?: boolean; className?: string }) {
  if (label === undefined && description === undefined) return <span className={cn('inline-flex', className)}>{control}</span>;
  return (
    <label className={cn('inline-flex items-start gap-2', disabled ? 'cursor-not-allowed' : 'cursor-pointer', className)}>
      <span className="flex shrink-0 pt-px">{control}</span>
      <span className="flex min-w-0 flex-col">
        {label !== undefined && (
          <span className={cn('ds-text-p-sm font-medium', disabled ? 'text-[var(--ds-text-default-quaternary)]' : 'text-[var(--ds-text-default-primary)]')}>
            {label}
          </span>
        )}
        {description !== undefined && <span className="ds-text-p-xs text-[var(--ds-text-default-tertiary)]">{description}</span>}
      </span>
    </label>
  );
}

const FOCUS_RING = 'peer-focus-visible:[box-shadow:var(--ds-shadow-focus-primary)] peer-data-[preview=focus]:[box-shadow:var(--ds-shadow-focus-primary)]';

/* ------------------------------------------------------------------ Checkbox */

const BOX = { sm: 'size-5 rounded-[var(--ds-radius-4xs)]', md: 'size-6 rounded-[var(--ds-radius-3xs)]', lg: 'size-7 rounded-[var(--ds-radius-2xs)]' };
const TICK = { sm: 'w-[11px]', md: 'w-[13px]', lg: 'w-[14px]' };
const DASH = { sm: 'w-3', md: 'w-3.5', lg: 'w-4' };

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'type'>, ChoiceTextProps {
  size?: ChoiceSize;
  /** Shows a dash instead of a tick (a "some selected" parent box). */
  indeterminate?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /** @deprecated Use `onCheckedChange`. */
  onChange?: InputHTMLAttributes<HTMLInputElement>['onChange'];
  ai?: AiHint;
  ref?: Ref<HTMLInputElement>;
}

export function Checkbox({ size = 'md', indeterminate = false, label, description, onCheckedChange, onChange, checked, defaultChecked, disabled, className, ai, ref, ...rest }: CheckboxProps) {
  if (onChange !== undefined) deprecated('Checkbox', 'onChange', 'onCheckedChange');
  const [own, setOwn] = useState(!!defaultChecked);
  const isChecked = checked ?? own;
  const local = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (local.current) local.current.indeterminate = indeterminate;
  }, [indeterminate]);
  const aiBinding = useAiPrimitive<HTMLInputElement>(
    {
      primitive: 'toggle',
      type: 'checkbox',
      label: typeof label === 'string' ? label : undefined,
      ariaLabel: rest['aria-label'],
      checked: isChecked,
      disabled,
      ...(indeterminate ? { state: { mixed: booleanValue(true) } } : {}),
    },
    ai
  );
  const inputRef = useMergedRef(useMergedRef(ref, local), aiRef(aiBinding));
  const on = isChecked || indeterminate;

  const control = (
    <span className="relative inline-flex">
      <input
        type="checkbox"
        ref={inputRef}
        checked={checked}
        defaultChecked={checked === undefined ? defaultChecked : undefined}
        disabled={disabled}
        aria-checked={indeterminate ? 'mixed' : undefined}
        onChange={e => {
          if (checked === undefined) setOwn(e.target.checked);
          onChange?.(e);
          onCheckedChange?.(e.target.checked);
        }}
        className="peer absolute inset-0 m-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
        data-ds-component="Checkbox"
        {...rest}
        {...aiAnchor(aiBinding.props)}
        onFocus={withAiFocus(rest.onFocus, aiBinding.props)}
      />
      <span
        aria-hidden
        className={cn(
          'pointer-events-none flex items-center justify-center border transition-[background-color,border-color,box-shadow] duration-150',
          BOX[size],
          on
            ? disabled
              ? 'bg-[var(--ds-bg-surface-indigo-fill-primary)] border-[color:var(--ds-stroke-default-accent-tertiary)]'
              : 'bg-[var(--ds-bg-states-indigo-solid-default)] border-transparent'
            : disabled
              ? 'bg-[var(--ds-bg-surface-gray-fill-tertiary)] border-[color:var(--ds-stroke-default-accent-secondary)]'
              : 'bg-[var(--ds-bg-surface-default-1)] border-[color:var(--ds-stroke-default-accent-primary)]',
          FOCUS_RING
        )}
      >
        {indeterminate ? (
          <span className={cn('h-0.5 rounded-full bg-[var(--ds-text-oncolor-primary)]', DASH[size])} />
        ) : (
          <Presence show={isChecked} preset="grow" className="flex">
            <svg viewBox="0 0 14 11" className={cn('h-auto text-[var(--ds-text-oncolor-primary)]', TICK[size])} fill="none">
              <path d="M1.5 5.75 5.25 9.25 12.5 1.75" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Presence>
        )}
      </span>
    </span>
  );
  return <ChoiceLayout control={control} label={label} description={description} disabled={disabled} className={className} />;
}

/* ------------------------------------------------------------------ Radio */

const DOT = { sm: 'size-2.5', md: 'size-3', lg: 'size-3.5' };
const RING = { sm: 'size-5', md: 'size-6', lg: 'size-7' };

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'type'>, ChoiceTextProps {
  size?: ChoiceSize;
  /** Called with `true` when this option is picked (a radio never unpicks itself). */
  onCheckedChange?: (checked: boolean) => void;
  /** @deprecated Use `onCheckedChange`. */
  onChange?: InputHTMLAttributes<HTMLInputElement>['onChange'];
  ai?: AiHint;
  ref?: Ref<HTMLInputElement>;
}

/** One option of a group: give every option of the group the same `name`. */
export function Radio({ size = 'md', label, description, checked, defaultChecked, disabled, className, ai, ref, onChange, onCheckedChange, ...rest }: RadioProps) {
  if (onChange !== undefined) deprecated('Radio', 'onChange', 'onCheckedChange');
  const [own, setOwn] = useState(!!defaultChecked);
  const isChecked = checked ?? own;
  const aiBinding = useAiPrimitive<HTMLInputElement>(
    { primitive: 'toggle', type: 'radio', label: typeof label === 'string' ? label : undefined, ariaLabel: rest['aria-label'], checked: isChecked, disabled },
    ai
  );
  const inputRef = useMergedRef(ref, aiRef(aiBinding));
  const control = (
    <span className="relative inline-flex">
      <input
        type="radio"
        ref={inputRef}
        checked={checked}
        defaultChecked={checked === undefined ? defaultChecked : undefined}
        disabled={disabled}
        onChange={e => {
          if (checked === undefined) setOwn(e.target.checked);
          onChange?.(e);
          onCheckedChange?.(e.target.checked);
        }}
        className="peer absolute inset-0 m-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
        data-ds-component="Radio"
        {...rest}
        {...aiAnchor(aiBinding.props)}
        onFocus={withAiFocus(rest.onFocus, aiBinding.props)}
      />
      {/* Drawn from the real input's state (peer-checked), so a group stays right when a sibling is picked. */}
      <span
        aria-hidden
        className={cn(
          'pointer-events-none flex items-center justify-center rounded-full border transition-[background-color,border-color,box-shadow] duration-150',
          RING[size],
          'bg-[var(--ds-bg-surface-default-1)] border-[color:var(--ds-stroke-default-accent-primary)]',
          'peer-checked:bg-[var(--ds-bg-states-indigo-accent-default)] peer-checked:border-[color:var(--ds-stroke-indigo-solid-secondary)]',
          size !== 'sm' && 'peer-checked:border-2',
          'peer-disabled:bg-[var(--ds-bg-surface-gray-fill-tertiary)] peer-disabled:border-[color:var(--ds-stroke-default-accent-secondary)]',
          'peer-checked:peer-disabled:bg-transparent peer-checked:peer-disabled:border-[color:var(--ds-stroke-indigo-accent-primary)]',
          '[&>span]:hidden peer-checked:[&>span]:block peer-disabled:[&>span]:bg-[var(--ds-bg-surface-indigo-fill-primary)]',
          FOCUS_RING
        )}
      >
        <span className={cn('rounded-full bg-[var(--ds-bg-states-indigo-solid-default)]', DOT[size])} />
      </span>
    </span>
  );
  return <ChoiceLayout control={control} label={label} description={description} disabled={disabled} className={className} />;
}

/* ------------------------------------------------------------------ Toggle */

const TRACK = { sm: 'h-5 w-8', md: 'h-6 w-10', lg: 'h-7 w-12' };
const KNOB = { sm: 'size-4', md: 'size-5', lg: 'size-6' };
const TRAVEL = { sm: 'translate-x-3', md: 'translate-x-4', lg: 'translate-x-5' };

export interface ToggleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'>, ChoiceTextProps {
  size?: ChoiceSize;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /**
   * The colour when on: `success` green (Figma) or `accent`, the website's indigo (the switches the
   * site uses today). Default `success`. `primary` is the old name of `accent`.
   */
  tone?: 'success' | 'accent' | 'primary';
  ai?: AiHint;
  ref?: Ref<HTMLButtonElement>;
}

/** An on/off switch (Figma: Form control, Type=Toggle). Green when on, as in Figma. */
export function Toggle({ size = 'md', label, description, checked, defaultChecked, onCheckedChange, disabled, tone: toneProp = 'success', className, ai, ref, onClick, ...rest }: ToggleProps) {
  if (toneProp === 'primary') deprecated('Toggle', 'tone="primary"', 'tone="accent"');
  const tone = toneProp === 'primary' ? 'accent' : toneProp;
  const [own, setOwn] = useState(!!defaultChecked);
  const isOn = checked ?? own;
  const aiBinding = useAiPrimitive<HTMLButtonElement>(
    { primitive: 'toggle', type: 'switch', label: typeof label === 'string' ? label : undefined, ariaLabel: rest['aria-label'], checked: isOn, disabled },
    ai
  );
  const buttonRef = useMergedRef(ref, aiRef(aiBinding));
  const control = (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      disabled={disabled}
      ref={buttonRef}
      data-ds-component="Toggle"
      onClick={e => {
        onClick?.(e);
        if (e.defaultPrevented) return;
        if (checked === undefined) setOwn(!isOn);
        onCheckedChange?.(!isOn);
      }}
      {...rest}
      {...aiAnchor(aiBinding.props)}
      onFocus={withAiFocus(rest.onFocus, aiBinding.props)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full p-0.5 outline-none transition-[background-color,box-shadow] duration-200',
        'focus-visible:[box-shadow:var(--ds-shadow-focus-gray)] data-[preview=focus]:[box-shadow:var(--ds-shadow-focus-gray)]',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        TRACK[size],
        isOn
          ? disabled
            ? tone === 'accent'
              ? 'bg-[var(--ds-bg-surface-indigo-fill-primary)]'
              : 'bg-[var(--ds-bg-surface-success-fill-primary)]'
            : tone === 'accent'
              ? 'bg-[var(--ds-bg-surface-indigo-solid-tertiary)]'
              : 'bg-[var(--ds-bg-surface-success-solid-tertiary)]'
          : disabled
            ? 'bg-[var(--ds-bg-surface-gray-fill-tertiary)]'
            : 'bg-[var(--ds-bg-surface-gray-fill-secondary)]'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'block rounded-full bg-[var(--ds-bg-surface-default-1)] transition-[transform,box-shadow] duration-200 ease-out',
          KNOB[size],
          isOn && TRAVEL[size],
          disabled
            ? isOn
              ? 'shadow-none'
              : 'border border-[color:var(--ds-stroke-default-accent-secondary)]'
            : cn('border border-[color:var(--ds-stroke-default-accent-tertiary)]', isOn ? '[box-shadow:var(--ds-shadow-drop-lg)]' : '[box-shadow:var(--sys-shadow-card)]')
        )}
      />
    </button>
  );
  return <ChoiceLayout control={control} label={label} description={description} disabled={disabled} className={className} />;
}
