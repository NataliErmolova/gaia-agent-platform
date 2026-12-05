import type { ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
export interface AppWindowSplitProps extends ComponentPropsWithRef<'div'> {
    direction?: 'row' | 'column';
}
export function AppWindowSplit({ direction = 'row', className, style, children, ...props }: AppWindowSplitProps) {
    return (<div {...props} data-ds-component="AppWindowSplit" style={{ ...style, ['--app-body-radius' as string]: '32px' }} className={cn('absolute -inset-2 flex min-h-0 gap-4', direction === 'column' && 'flex-col', className)}>
      {children}
    </div>);
}
