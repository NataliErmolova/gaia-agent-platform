'use client';
import '../tokens/tokens.css';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { SURFACE_CLASS, SurfaceProvider } from '../foundations/surface';
import { Help } from '../Help/Help';
export interface GroupTrayProps {
    icon?: ReactNode;
    title: ReactNode;
    help?: ReactNode;
    className?: string;
    children: ReactNode;
}
export function GroupTray({ icon, title, help, className, children }: GroupTrayProps) {
    return (<section data-layer="group-tray" data-build-out="" data-ds-component="GroupTray" className={cn('flex min-w-0 flex-col gap-3 p-2', SURFACE_CLASS.well, className)}>
      <h3 className="flex min-w-0 items-center gap-2">
        <span className="ds-text-p-sm inline-flex h-9 min-w-0 items-center gap-2 rounded-full border border-stroke-secondary bg-bg-solid-primary px-3 font-semibold text-[var(--ds-text-default-primary)] [box-shadow:var(--sys-shadow-control)]">
          {icon && <span className="flex shrink-0 text-[var(--ds-text-default-tertiary)] [&_svg]:size-4">{icon}</span>}
          <span className="min-w-0 truncate">{title}</span>
        </span>
        {help && <Help as="tooltip" topic={typeof title === 'string' ? title : undefined}>{help}</Help>}
      </h3>
      <SurfaceProvider level={2}>{children}</SurfaceProvider>
    </section>);
}
