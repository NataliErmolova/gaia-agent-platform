'use client';
import '../tokens/tokens.css';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
export interface GroupLabelProps {
    children: ReactNode;
    htmlFor?: string;
    className?: string;
}
export function GroupLabel({ children, htmlFor, className }: GroupLabelProps) {
    const content = htmlFor ? <label htmlFor={htmlFor}>{children}</label> : children;
    return (<h4 data-ds-component="GroupLabel" data-ds-text="" className={cn('ds-text-p-sm pl-2 font-semibold text-[var(--ds-text-default-primary)]', className)}>
      {content}
    </h4>);
}
