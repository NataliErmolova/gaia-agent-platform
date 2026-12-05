'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '@/lib/i18n';

/** A panel that slides in from the right (Radix Dialog). */
export function Sheet({ open, onOpenChange, title, icon, children, footer }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: string; icon?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  const { t } = useT();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-foreground/20 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed inset-y-3 right-3 z-50 flex w-[min(420px,calc(100vw-24px))] flex-col gap-4 rounded-3xl border bg-card p-5 shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right">
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="flex items-center gap-2 text-base font-semibold">
              {icon && <span className="flex size-8 items-center justify-center rounded-full bg-muted [&_svg]:size-4">{icon}</span>}
              {title}
            </Dialog.Title>
            <Dialog.Close className="rounded-full p-2 text-muted-foreground hover:bg-muted" aria-label={t.close}><X className="size-4" /></Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          <div className="min-h-0 flex-1 overflow-auto">{children}</div>
          {footer}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
