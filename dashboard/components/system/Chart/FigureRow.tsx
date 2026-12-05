'use client';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Help } from '../Help/Help';
export interface FigureRowProps {
    label: string;
    value: ReactNode;
    detail?: ReactNode;
    help?: ReactNode;
    change?: ReactNode;
    className?: string;
}
export function FigureRow({ label, value, detail, help, change, className }: FigureRowProps) {
    return (<div data-ds-component="FigureRow" className={cn('flex min-h-11 min-w-0 items-center gap-3 border-t border-stroke-tertiary px-3 py-2 first:border-t-0', className)}>
      <span className="flex min-w-0 flex-1 items-center gap-1">
        <span className="ds-text-p-sm min-w-0 truncate text-text-secondary">{label}</span>
        {help && <Help as="tooltip" topic={label}>{help}</Help>}
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className="flex items-center gap-2">
          {change}
          <span className="ds-text-p-md font-semibold tabular-nums text-text-primary">{value}</span>
        </span>
        {detail && <span className="ds-text-p-xs tabular-nums text-text-tertiary">{detail}</span>}
      </span>
    </div>);
}
