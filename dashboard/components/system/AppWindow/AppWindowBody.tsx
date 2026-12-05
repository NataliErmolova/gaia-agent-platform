import type { ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { deprecated } from '../vocabulary';
import { AppBottomBar, APP_BOTTOM_BAR_HEIGHT, placeIslands, type AppLayout, type PlacedIsland } from '../AppToolbar/placement';
import '../tokens/semantic.css';

export interface AppWindowBodyProps extends ComponentPropsWithRef<'div'> {
  /** A Layover owns the fill and border of the card that recedes. */
  layered?: boolean;
  /** Draw the window body's ring. */
  framed?: boolean;
  /** The same app in a fullscreen tab has no card corners or ring. */
  appearance?: 'window' | 'plain';
  /**
   * @deprecated Every app body has the same translucent tint (--sys-body-tint: white in light mode,
   * black in dark), so there is nothing to choose. Ignored.
   */
  surface?: 'ground' | 'frame';
  islands?: readonly PlacedIsland[];
  layout?: AppLayout;
}

/**
 * The app-sized surface beneath AppToolbar, not an in-page PanelCard: the window inside every app,
 * always the same translucent tint over the window's own (white in light mode, black in dark).
 * Its content sits in a frame 8px inside it, so nothing the app draws reaches its edges. In a window
 * the frame's corners are 24px (32 minus the inset) and it publishes them as `--app-body-radius`:
 * a card that fills the body (a Layover, a MediaFrame `radius="window"`) takes that radius.
 */
export function AppWindowBody({ layered = false, framed = false, appearance = 'window', surface, islands, layout = 'desktop', className, style, children, ...props }: AppWindowBodyProps) {
  if (surface !== undefined) deprecated('AppWindowBody', 'surface', 'nothing (every app body has the same tint)');
  const spots = layout === 'desktop' ? undefined : placeIslands(islands, layout);
  const hasBottomBar = !!spots && (spots.bottomStart.length > 0 || spots.bottomEnd.length > 0);
  return (
    <div
      {...props}
      data-ds-component="AppWindowBody"
      data-appearance={appearance}
      data-ds-scroll-root=""
      style={{ ...style, ['--app-bottom-bar' as string]: hasBottomBar ? `${APP_BOTTOM_BAR_HEIGHT}px` : '0px' }}
      className={cn(
        'ds-window-body relative h-full min-h-0 w-full overflow-hidden',
        appearance === 'window' && 'rounded-[32px]',
        // A Layover inside carries the fill of the card that recedes.
        layered ? 'bg-transparent' : 'bg-[var(--sys-body-tint)]',
        appearance === 'window' && framed && !layered && 'ds-ring',
        className,
      )}
    >
      <div
        data-app-body-frame=""
        className={cn('absolute inset-2 min-h-0', appearance === 'window' && 'rounded-[24px]')}
        style={appearance === 'window' ? ({ ['--app-body-radius' as string]: '24px' }) : undefined}
      >
        {children}
      </div>
      {hasBottomBar && layout !== 'desktop' && <AppBottomBar islands={islands} layout={layout} />}
    </div>
  );
}
