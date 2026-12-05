import type { ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { deprecated } from '../vocabulary';
import { AppBottomBar, APP_BOTTOM_BAR_HEIGHT, placeIslands, type AppLayout, type PlacedIsland } from '../AppToolbar/placement';
import '../tokens/semantic.css';
export interface AppWindowBodyProps extends ComponentPropsWithRef<'div'> {
    layered?: boolean;
    framed?: boolean;
    appearance?: 'window' | 'plain';
    surface?: 'ground' | 'frame';
    islands?: readonly PlacedIsland[];
    layout?: AppLayout;
}
export function AppWindowBody({ layered = false, framed = false, appearance = 'window', surface, islands, layout = 'desktop', className, style, children, ...props }: AppWindowBodyProps) {
    if (surface !== undefined)
        deprecated('AppWindowBody', 'surface', 'nothing (every app body has the same tint)');
    const spots = layout === 'desktop' ? undefined : placeIslands(islands, layout);
    const hasBottomBar = !!spots && (spots.bottomStart.length > 0 || spots.bottomEnd.length > 0);
    return (<div {...props} data-ds-component="AppWindowBody" data-appearance={appearance} data-ds-scroll-root="" style={{ ...style, ['--app-bottom-bar' as string]: hasBottomBar ? `${APP_BOTTOM_BAR_HEIGHT}px` : '0px' }} className={cn('ds-window-body relative h-full min-h-0 w-full overflow-hidden', appearance === 'window' && 'rounded-[32px]', layered ? 'bg-transparent' : 'bg-[var(--sys-body-tint)]', appearance === 'window' && framed && !layered && 'ds-ring', className)}>
      <div data-app-body-frame="" className={cn('absolute inset-2 min-h-0', appearance === 'window' && 'rounded-[24px]')} style={appearance === 'window' ? ({ ['--app-body-radius' as string]: '24px' }) : undefined}>
        {children}
      </div>
      {hasBottomBar && layout !== 'desktop' && <AppBottomBar islands={islands} layout={layout}/>}
    </div>);
}
