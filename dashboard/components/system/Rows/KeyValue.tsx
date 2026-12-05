'use client';

import '../tokens/tokens.css';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, sealedHint, shownText, useFieldSealed } from '@/components/ui/aiPrimitiveProps';

/*
  KeyValue (promoted from the Products rebuild's candidates, 2026-11-26; same look): a read-only fact
  with no container of its own, a fixed label column and its value. For facts in a row container use
  FieldRow `layout="inline"` inside a FieldList instead.
*/

export interface KeyValueProps {
  label: string;
  children: ReactNode;
  /** The label column's width, px (default 144, so facts in a card line up). */
  labelWidth?: number;
  className?: string;
  /** Inside an `AiRegion` the fact reads as text under its label; secret-looking facts are sealed. */
  ai?: AiHint;
}

/** A read-only fact: a fixed label column (P sm, tertiary) and its value (P sm Medium). */
export function KeyValue({ label, children, labelWidth = 144, className, ai }: KeyValueProps) {
  const sealed = useFieldSealed(ai, { label });
  const aiBinding = useAiPrimitive<HTMLDivElement>({ primitive: 'copyable', type: 'key-value', label, text: shownText(children) }, sealedHint(ai, sealed));
  return (
    <div ref={aiRef(aiBinding)} {...aiAnchor(aiBinding.props)} data-ds-component="KeyValue" className={cn('flex min-w-0 items-start gap-2', className)}>
      <span className="ds-text-p-sm shrink-0 text-[var(--ds-text-default-tertiary)]" style={{ width: labelWidth }}>
        {label}
      </span>
      <span className="ds-text-p-sm min-w-0 flex-1 break-words font-medium text-[var(--ds-text-default-primary)]">{children}</span>
    </div>
  );
}
