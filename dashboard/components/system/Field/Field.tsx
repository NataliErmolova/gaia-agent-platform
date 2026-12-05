import '../tokens/tokens.css';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Collapse } from '../motion';
import { deprecated } from '../vocabulary';

/**
 * The label / control / description column every design system field shares (Figma: "Label + Frame" with a
 * 4px gap, then the helper text 8px below). Input, Textarea and DatePicker render it; use it directly
 * to give any other control the same label and description line.
 *
 * Vocabulary (the same on every field): `label` the visible name, `description` the line under the
 * control, `error` (`true` marks it invalid; text replaces the description, in red).
 */
export interface FieldProps {
  /** Text above the control (Figma: Label, P sm/Medium). */
  label?: ReactNode;
  /** `id` of the control the label points at. */
  htmlFor?: string;
  /** Line under the control (Figma: Helper text). Replaced by `error` when that is text. */
  description?: ReactNode;
  /** @deprecated Use `description`. */
  helperText?: ReactNode;
  /** `true` marks the field invalid; text is also shown as the description line, in red. */
  error?: boolean | ReactNode;
  /** Description line size: `sm` for the 40px field, `xs` for the 56px label-inside field. */
  helperSize?: 'sm' | 'xs';
  /** `id` of the description line, for the control's `aria-describedby`. */
  helperId?: string;
  /** Layout-only classes for the column (a width, `flex-1`). */
  className?: string;
  /** Grows to the height left in a column, and its control with it (a long text field at the foot of a panel). */
  fill?: boolean;
  children: ReactNode;
}

export function Field({ label, htmlFor, description, helperText, error, helperSize = 'sm', helperId, className, fill = false, children }: FieldProps) {
  if (helperText !== undefined) deprecated('Field', 'helperText', 'description');
  const errorText = typeof error === 'string' || (error && typeof error === 'object') ? error : null;
  const helper = errorText ?? description ?? helperText;
  return (
    <div data-ds-component="Field" className={cn('flex min-w-0 flex-col', fill && 'min-h-0 flex-1', className)}>
      <div className={cn('flex min-w-0 flex-col gap-1', fill && 'min-h-0 flex-1')}>
        {label !== undefined && label !== null && (
          <label htmlFor={htmlFor} className="ds-text-p-sm font-medium text-[var(--ds-text-default-primary)]">
            {label}
          </label>
        )}
        {children}
      </div>
      {/* The description / error line grows in and out instead of pushing the layout in one jump. Its
          8px gap is its own top padding, inside the fold, so closed it takes no room at all. */}
      <Collapse open={helper !== undefined && helper !== null && helper !== false}>
        <p
          id={helperId}
          className={cn(
            'pt-2 transition-colors duration-150',
            helperSize === 'xs' ? 'ds-text-p-xs' : 'ds-text-p-sm',
            error ? 'text-[var(--ds-text-error-tertiary)]' : 'text-[var(--ds-text-default-tertiary)]'
          )}
        >
          {helper}
        </p>
      </Collapse>
    </div>
  );
}
