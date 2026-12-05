'use client';

import * as C from '@radix-ui/react-collapsible';
import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

/** A labelled section that opens and closes (Radix Collapsible). */
export function Collapsible({ trigger, children, defaultOpen = false }: { trigger: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <C.Root open={open} onOpenChange={setOpen} className="flex min-w-0 flex-col gap-2">
      <C.Trigger className="group flex items-center gap-1.5 self-start rounded-full text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {trigger}
        <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" />
      </C.Trigger>
      <C.Content className="min-w-0">{children}</C.Content>
    </C.Root>
  );
}
