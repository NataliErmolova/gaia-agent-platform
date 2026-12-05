import '../tokens/tokens.css';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Collapse } from '../motion';
import { deprecated } from '../vocabulary';
export interface FieldProps {
    label?: ReactNode;
    htmlFor?: string;
    description?: ReactNode;
    helperText?: ReactNode;
    error?: boolean | ReactNode;
    helperSize?: 'sm' | 'xs';
    helperId?: string;
    className?: string;
    fill?: boolean;
    children: ReactNode;
}
export function Field({ label, htmlFor, description, helperText, error, helperSize = 'sm', helperId, className, fill = false, children }: FieldProps) {
    if (helperText !== undefined)
        deprecated('Field', 'helperText', 'description');
    const errorText = typeof error === 'string' || (error && typeof error === 'object') ? error : null;
    const helper = errorText ?? description ?? helperText;
    return (<div data-ds-component="Field" className={cn('flex min-w-0 flex-col', fill && 'min-h-0 flex-1', className)}>
      <div className={cn('flex min-w-0 flex-col gap-1', fill && 'min-h-0 flex-1')}>
        {label !== undefined && label !== null && (<label htmlFor={htmlFor} className="ds-text-p-sm font-medium text-[var(--ds-text-default-primary)]">
            {label}
          </label>)}
        {children}
      </div>
      
      <Collapse open={helper !== undefined && helper !== null && helper !== false}>
        <p id={helperId} className={cn('pt-2 transition-colors duration-150', helperSize === 'xs' ? 'ds-text-p-xs' : 'ds-text-p-sm', error ? 'text-[var(--ds-text-error-tertiary)]' : 'text-[var(--ds-text-default-tertiary)]')}>
          {helper}
        </p>
      </Collapse>
    </div>);
}
