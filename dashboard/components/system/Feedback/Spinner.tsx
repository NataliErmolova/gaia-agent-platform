'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import { cn } from '@/lib/utils/tailwindMerge';

/** For work of unknown length under ten seconds; always pair with a label saying what is happening. */
export function Spinner({ size = 'md', label, className }: { size?: 'sm' | 'md' | 'lg'; label?: string; className?: string }) {
  const px = { sm: 14, md: 18, lg: 24 }[size];
  return (
    <span role="status" data-ds-component="Spinner" className={cn('inline-flex items-center gap-2 text-[var(--sys-ink-muted)]', className)}>
      <svg viewBox="0 0 24 24" fill="none" aria-hidden className="animate-spin motion-reduce:[animation-duration:3s]" style={{ width: px, height: px }}>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      {label ? <span className="ds-text-p-sm">{label}</span> : <span className="sr-only">Loading</span>}
    </span>
  );
}
