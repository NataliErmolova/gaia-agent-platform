'use client';

import { useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties } from 'react';
import { Unfold } from '@/components/layers/Unfold';
import { cn } from '@/lib/utils/tailwindMerge';
import type { ReactNode } from 'react';
import { SkeletonPills } from '../Feedback/Skeletons';
import { PanelActionSpace } from './PanelActionSpace';

export interface AppPanelProps extends ComponentProps<typeof Unfold> {
  /**
   * `hug` (default): as tall as its content; the host box must not stretch it (no fixed height,
   * no `bottom` inset). `fill`: fills the box its host gives it (the products and data-connect columns).
   * `fit`: as tall as its content, up to the host box's `max-height`; past it the content scrolls
   * (dropdowns from a header: the host sets `max-height`, never `height`).
   */
  height?: 'hug' | 'fill' | 'fit';
  /**
   * Scrolls the content inside the panel. With `hug` it grows up to `--ds-panel-max` (480px; set the
   * variable on the host to change it) and scrolls past it; with `fill` it scrolls inside the box.
   * Off, everything shows (`hug`) or the overflow is clipped (`fill`).
   */
  scroll?: boolean;
  /**
   * The header (title and close) floats over a blur, so content scrolls under it softly. On by
   * default, as in every system panel with a header (BlurBand); `false` for a panel that never scrolls.
   */
  headerBlur?: boolean;
  /** The panel's edge is the card ring (the gradient border), not the tray's line. */
  framed?: boolean;
  /** Shows skeleton rows until the panel's content is ready. */
  loading?: boolean;
  skeleton?: ReactNode;
  /**
   * How wide the panel may get: sm 420, md 560 (default), lg 760, xl 960, or `fill` (exactly the
   * box its host gives it, for a panel that is a column). A panel never spreads over a whole window
   * by default: in a box wider than its width it takes its width and stands under the control
   * that opened it, kept inside the box.
   */
  width?: AppPanelWidth;
}

export type AppPanelWidth = 'sm' | 'md' | 'lg' | 'xl' | 'fill';
export const APP_PANEL_WIDTH: Record<Exclude<AppPanelWidth, 'fill'>, number> = { sm: 420, md: 560, lg: 760, xl: 960 };
/** Room kept between a placed panel and its box's sides, px. */
const SIDE_INSET = 16;

/**
 * Where a panel stands in a box wider than it: its width, centred under its origin, kept inside the
 * box. Null when the box is no wider than the panel (it fills the box, as before).
 */
function placeIn(host: HTMLElement, origin: HTMLElement | null, max: number, fill: boolean): CSSProperties | null {
  const W = host.clientWidth;
  if (!W || W <= max + SIDE_INSET * 2) return null;
  const frame = host.getBoundingClientRect();
  const k = frame.width / (host.offsetWidth || 1) || 1;
  const o = origin?.getBoundingClientRect();
  const centre = o && o.width ? (o.left + o.width / 2 - frame.left) / k : W / 2;
  const left = Math.max(SIDE_INSET, Math.min(centre - max / 2, W - SIDE_INSET - max));
  return { position: 'absolute', top: 0, left, width: max, ...(fill ? { bottom: 0 } : {}) };
}

/**
 * The app panel that unfolds out of the control that opened it (layers `Unfold`, unchanged: its
 * motion, title pill, close and focus handling all come from there). Sits inside `AnimatePresence`.
 */
export function AppPanel({ height = 'hug', scroll = false, headerBlur = true, framed = false, loading = false, skeleton, width = 'md', className, contentClassName, island, children, ...rest }: AppPanelProps) {
  const hug = height === 'hug';
  const fit = height === 'fit';
  // Measured before the panel mounts (a probe, then the panel in the same frame), so its unfold
  // grows into the box it keeps.
  const probe = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<CSSProperties | null | undefined>(width === 'fill' ? null : undefined);
  useLayoutEffect(() => {
    if (width === 'fill') return;
    const host = probe.current?.parentElement;
    setBox(host ? placeIn(host, rest.origin(), APP_PANEL_WIDTH[width], height === 'fill') : null);
    // Once per opening: a panel keeps the box it opened in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (box === undefined) return <div ref={probe} aria-hidden className="pointer-events-none absolute inset-0" />;
  const panel = (
    <Unfold
      {...rest}
      headerBlur={headerBlur}
      island={island ? <PanelActionSpace className="contents">{island}</PanelActionSpace> : undefined}
      className={cn(
        // The header blur is a backdrop-filter, which Chromium paints past a rounded clip: it gets the
        // panel's own top corners, or it shows square ones over them.
        headerBlur && '[&_[data-header-blur]]:rounded-t-max',
        framed && 'ds-panel-framed',
        'ds-app-panel',
        height !== 'fill' && '!h-auto [&>[data-layer=panel]]:!h-auto',
        fit && 'max-h-[inherit] [&>[data-layer=panel]]:max-h-[inherit]',
        className
      )}
      contentClassName={cn(
        hug || fit ? 'flex-auto' : '',
        fit ? '' : scroll ? (hug ? 'max-h-[var(--ds-panel-max,480px)]' : '') : hug ? '!overflow-visible' : '!overflow-hidden',
        contentClassName
      )}
    >
      {loading ? skeleton ?? <SkeletonPills rows={3} avatar /> : children}
    </Unfold>
  );
  return box ? (
    <div data-app-panel-placed="" style={box}>
      {panel}
    </div>
  ) : (
    panel
  );
}
