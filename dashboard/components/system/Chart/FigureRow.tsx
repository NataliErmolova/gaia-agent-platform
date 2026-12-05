'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Help } from '../Help/Help';

export interface FigureRowProps {
  label: string;
  /** The figure, formatted ("1,240", "6:12", "38%"). */
  value: ReactNode;
  /** A smaller line under the value ("of 1,240", "412 people"). */
  detail?: ReactNode;
  /** What the figure counts, behind a (?) beside the label. */
  help?: ReactNode;
  /** A change against another period or agent, after the value (a Badge or a short coloured text). */
  change?: ReactNode;
  className?: string;
}

/**
 * One figure in a group: its name on the left (with a (?) for how it is counted), the value on the right. Rows in a
 * FieldGroup are divided by hairlines, like a grouped list in iOS Settings.
 */
export function FigureRow({ label, value, detail, help, change, className }: FigureRowProps) {
  return (
    <div data-ds-component="FigureRow" className={cn('flex min-h-11 min-w-0 items-center gap-3 border-t border-stroke-tertiary px-3 py-2 first:border-t-0', className)}>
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
    </div>
  );
}
