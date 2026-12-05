'use client';

import '../tokens/tokens.css';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';

/*
  GroupLabel (promoted from the Products rebuild's candidates, 2026-11-26; same look): the heading of
  a group of rows or cards inside a panel. P sm SemiBold, 8px in. With `htmlFor` it labels that control.
*/

export interface GroupLabelProps {
  children: ReactNode;
  /** Labels this control (renders a <label>). */
  htmlFor?: string;
  /** Placement only. */
  className?: string;
}

/** A group's heading (P sm SemiBold, 8px in). With `htmlFor` it labels that control. */
export function GroupLabel({ children, htmlFor, className }: GroupLabelProps) {
  const content = htmlFor ? <label htmlFor={htmlFor}>{children}</label> : children;
  return (
    <h4 data-ds-component="GroupLabel" data-ds-text="" className={cn('ds-text-p-sm pl-2 font-semibold text-[var(--ds-text-default-primary)]', className)}>
      {content}
    </h4>
  );
}
