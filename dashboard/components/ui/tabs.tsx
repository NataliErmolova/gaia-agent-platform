'use client';

import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/cn';

/** A pill switch between a few options (Radix Tabs, used as a segmented control). */
export function Segmented<T extends string>({ value, onChange, items, label, className, size = 'sm' }: {
  value: T; onChange: (v: T) => void; items: { value: T; label: React.ReactNode; disabled?: boolean; title?: string }[];
  label: string; className?: string; size?: 'sm' | 'md';
}) {
  return (
    <TabsPrimitive.Root value={value} onValueChange={v => onChange(v as T)} className={className}>
      <TabsPrimitive.List aria-label={label} className="flex w-full items-center gap-1 rounded-full bg-muted p-1">
        {items.map(i => (
          <TabsPrimitive.Trigger key={i.value} value={i.value} disabled={i.disabled} title={i.title}
            className={cn(
              'flex-1 whitespace-nowrap rounded-full px-3 font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm',
              size === 'sm' ? 'h-7 text-xs' : 'h-8 text-sm',
            )}>
            {i.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}
