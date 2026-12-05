import type { ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';

export interface AppWindowSplitProps extends ComponentPropsWithRef<'div'> {
  /** Stack the columns (phones) instead of setting them side by side. */
  direction?: 'row' | 'column';
}

/**
 * The app window's body split into separate windows (2–3 columns that each stand on their own: a form and
 * its preview, tools | canvas | inspector). The columns take exactly the space the body's own card would:
 * flush with the body's edges and its 32px corners, with only a 16px gap between them, so splitting a
 * window never makes it smaller. Put it straight inside AppWindowBody (it reaches out over the body's
 * 8px frame) and open the window `layered`, so the body draws no card or ring of its own behind the
 * columns. Each column is a framed `ScrollContainer radius="window"` (or anything on `--app-body-radius`),
 * which picks up the body's corner here.
 */
export function AppWindowSplit({ direction = 'row', className, style, children, ...props }: AppWindowSplitProps) {
  return (
    <div
      {...props}
      data-ds-component="AppWindowSplit"
      style={{ ...style, ['--app-body-radius' as string]: '32px' }}
      className={cn('absolute -inset-2 flex min-h-0 gap-4', direction === 'column' && 'flex-col', className)}
    >
      {children}
    </div>
  );
}
