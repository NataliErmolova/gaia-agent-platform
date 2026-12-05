'use client';
import '../tokens/tokens.css';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, sealedHint, shownText, useFieldSealed } from '@/components/ui/aiPrimitiveProps';
export interface KeyValueProps {
    label: string;
    children: ReactNode;
    labelWidth?: number;
    className?: string;
    ai?: AiHint;
}
export function KeyValue({ label, children, labelWidth = 144, className, ai }: KeyValueProps) {
    const sealed = useFieldSealed(ai, { label });
    const aiBinding = useAiPrimitive<HTMLDivElement>({ primitive: 'copyable', type: 'key-value', label, text: shownText(children) }, sealedHint(ai, sealed));
    return (<div ref={aiRef(aiBinding)} {...aiAnchor(aiBinding.props)} data-ds-component="KeyValue" className={cn('flex min-w-0 items-start gap-2', className)}>
      <span className="ds-text-p-sm shrink-0 text-[var(--ds-text-default-tertiary)]" style={{ width: labelWidth }}>
        {label}
      </span>
      <span className="ds-text-p-sm min-w-0 flex-1 break-words font-medium text-[var(--ds-text-default-primary)]">{children}</span>
    </div>);
}
