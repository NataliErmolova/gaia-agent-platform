import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
export function SettingsThumbnail({ children, size = 'default' }: {
    children: ReactNode;
    size?: 'default' | 'compact';
}) {
    return (<span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center overflow-hidden border border-stroke-secondary bg-bg-solid-base', size === 'compact' ? 'h-11 w-11 rounded-xl' : 'h-14 w-14 rounded-[16px]')}>
      {children}
    </span>);
}
