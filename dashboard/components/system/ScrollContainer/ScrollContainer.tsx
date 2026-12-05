'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { ScrollOwner, useScrollOwner } from '../foundations/scroll';
import { SurfaceProvider } from '../foundations/surface';
import { BlurBand } from '../Layer/Layer';

/*
  ScrollContainer: how every panel with scrolling content scrolls.

  The container is the box (its corners, its ring, its ground); the scroll runs inside it edge to
  edge. The padding is part of the scroll, so content scrolls right up to and under the container's
  edges: there is never a fixed gap at the top or bottom (or the sides, horizontally), and the
  cards inside are never cut by a padded edge. The bar is hidden (the system's default).

    <ScrollContainer framed className="h-full">…cards…</ScrollContainer>                 vertical
    <ScrollContainer direction="horizontal" padding="sm">…tiles…</ScrollContainer>        horizontal

  Give it a size from its host: a height or a max-height for vertical (it hugs its content up to a
  max-height, then scrolls), a width for horizontal.

  It is the scroll owner for what it holds (`useScrollOwner()` is true inside), and it clears the
  chrome floating over it: a header band or footer island that publishes `--ds-chrome-top` /
  `--ds-chrome-bottom` on this container (or around it) is padded clear of automatically, and the
  values are reset to 0 inside so a nested scroller never clears them twice. With `surface="ground"`
  it is the ground (level 0) for the cards inside.
*/

export type ScrollDirection = 'vertical' | 'horizontal';
export type ScrollSpace = 'none' | 'xs' | 'sm' | 'md';

/** The spaces, in px. */
const SPACE: Record<ScrollSpace, number> = { none: 0, xs: 4, sm: 8, md: 16 };
const GAP: Record<ScrollSpace, string> = { none: 'gap-0', xs: 'gap-1', sm: 'gap-2', md: 'gap-4' };

export interface ScrollContainerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  children: ReactNode;
  /** Which way it scrolls. Default `vertical`. */
  direction?: ScrollDirection;
  /** False lets this surface grow inside an ancestor scroll area, without a nested scroller. */
  scroll?: boolean;
  /** The card ring around the container. */
  framed?: boolean;
  /** Background: `ground`, `tinted` for a panel shell, or `none` to share the parent surface. */
  surface?: 'ground' | 'tinted' | 'none';
  /**
   * Corner radius of the container. Default `lg` (32px); `sm` (16px) for a column 8px inside a 24px window body;
   * `window` follows the app body (`--app-body-radius`, 24 in a window): a column that stands on the window body itself.
   */
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'window';
  /**
   * Which corners take the radius. `bottom`: only the foot (an area that runs to the bottom of a rounded
   * column): what scrolls under it is clipped to the column's curve, and a `fill` field that reaches the
   * foot takes the same corners (`--ds-foot-radius`).
   */
  corners?: 'all' | 'bottom';
  /** Space between the container's edge and its content, inside the scroll. Default `sm` (8px). */
  padding?: ScrollSpace;
  /** Space between the items. Default `sm` (8px). */
  gap?: ScrollSpace;
  /** The card shadow around the container (a container standing on the window body). */
  elevated?: boolean;
  /**
   * The scroll area reaches this far past the container's box on every side and pads back in by as
   * much: the content stays where it is, its shadows are never cut, and it scrolls out right at the
   * edge of what is around (a container 16px in from the window body, with `md`, scrolls to the
   * body's edges). The container doesn't clip then (no corners or ring of its own). Default `none`.
   */
  bleed?: ScrollSpace;
  /** Classes for the scrolling content (room at the foot for a floating island…). */
  contentClassName?: string;
  /** The container (outer box). */
  ref?: Ref<HTMLDivElement>;
  /** The element that scrolls (to read or set its scroll position, or watch it). */
  scrollRef?: Ref<HTMLDivElement>;
  /**
   * The container's head (its tabs, a title, a search). By default it floats: the whole container
   * scrolls under it on a frosted band, with no fixed margin above or below the content.
   */
  header?: ReactNode;
  /** `floating` (default): over the content on a blurred band. `static`: a fixed row above the scroll, for a panel that needs it. */
  headerPlacement?: 'floating' | 'static';
}

const RADIUS = { none: 'rounded-none', sm: 'rounded-[var(--ds-radius-5xl)]', md: 'rounded-3xl', lg: 'rounded-[32px]', window: 'rounded-[var(--app-body-radius,32px)]' } as const;
const FOOT = { none: 'rounded-b-none', sm: 'rounded-b-[var(--ds-radius-5xl)]', md: 'rounded-b-3xl', lg: 'rounded-b-[32px]', window: 'rounded-b-[var(--app-body-radius,32px)]' } as const;
const FOOT_RADIUS = { none: '0px', sm: 'var(--ds-radius-5xl)', md: 'var(--radius-3xl)', lg: '32px', window: 'var(--app-body-radius,32px)' } as const;

export function ScrollContainer({
  children,
  direction = 'vertical',
  scroll = true,
  framed = false,
  surface = 'ground',
  radius = 'lg',
  corners = 'all',
  padding = 'sm',
  gap = 'sm',
  elevated = false,
  bleed = 'none',
  className,
  style,
  contentClassName,
  ref,
  scrollRef,
  header,
  headerPlacement = 'floating',
  ...rest
}: ScrollContainerProps) {
  const floating = header != null && headerPlacement === 'floating';
  const vertical = direction === 'vertical';
  const ancestorScrolls = useScrollOwner();
  const actualBleed = scroll ? bleed : 'none';
  return (
    <div
      ref={ref}
      data-ds-component="ScrollContainer"
      className={cn(
        'flex min-h-0 min-w-0',
        !scroll ? 'overflow-visible' : actualBleed === 'none' ? 'overflow-hidden' : 'relative overflow-visible',
        vertical ? 'flex-col' : 'flex-row',
        corners === 'bottom' ? FOOT[radius] : RADIUS[radius],
        surface === 'ground' && 'bg-bg-solid-base',
        surface === 'tinted' && 'bg-[var(--sys-shell-tint)] text-text-primary',
        framed && 'relative ds-ring',
        floating && 'relative',
        elevated && '[box-shadow:var(--sys-shadow-raised)]',
        className
      )}
      style={{
        ['--sc-pad' as string]: `${SPACE[padding]}px`,
        // A `fill` field that reaches the foot takes the container's bottom corners.
        ...(radius !== 'none' ? { ['--ds-foot-radius' as string]: FOOT_RADIUS[radius] } : {}),
        ['--sc-bleed' as string]: `${SPACE[actualBleed]}px`,
        // Read here (the chrome may publish on this very element), reset on the scroll area below.
        ['--sc-chrome-top' as string]: 'var(--ds-chrome-top, 0px)',
        ['--sc-chrome-bottom' as string]: 'var(--ds-chrome-bottom, 0px)',
        ...style,
      }}
      {...rest}
    >
      {header != null && !floating && (
        // A fixed head: a row above the scroll, inset like the content.
        <div data-scroll-head="" className="shrink-0 px-[calc(var(--sc-pad)+var(--sc-bleed))] pt-[var(--sc-pad)]">{header}</div>
      )}
      <div
        ref={scrollRef}
        data-scroll={scroll ? direction : undefined}
        data-scroll-root={floating ? '' : undefined}
        className={cn(
          'flex',
          vertical ? 'flex-col' : 'flex-row',
          scroll && 'flex-1 overscroll-contain',
          scroll && (vertical ? 'min-h-0 overflow-y-auto overflow-x-hidden' : 'min-w-0 overflow-x-auto overflow-y-hidden'),
          actualBleed !== 'none' && 'absolute inset-[calc(var(--sc-bleed)*-1)]',
          'px-[calc(var(--sc-pad)+var(--sc-bleed))]',
          vertical && scroll
            ? floating ? 'pb-[calc(var(--sc-pad)+var(--sc-bleed)+var(--sc-chrome-bottom))] pt-[calc(var(--sc-bleed)+var(--sc-chrome-top)+var(--ds-chrome-top,0px))]' : 'pb-[calc(var(--sc-pad)+var(--sc-bleed)+var(--sc-chrome-bottom))] pt-[calc(var(--sc-pad)+var(--sc-bleed)+var(--sc-chrome-top))]'
            : 'py-[calc(var(--sc-pad)+var(--sc-bleed))]',
          scroll && '[--ds-chrome-bottom:0px] [--ds-chrome-top:0px]',
          GAP[gap],
          contentClassName
        )}
      >
        <ScrollOwner owns={scroll || ancestorScrolls}>
          {floating ? (
            // The band publishes its height on this scroll area; what is inside starts from zero again,
            // so a scroller nested in it never clears the band twice.
            <div className="contents [--ds-chrome-bottom:0px] [--ds-chrome-top:0px]">{surface !== 'none' ? <SurfaceProvider level={0}>{children}</SurfaceProvider> : children}</div>
          ) : surface !== 'none' ? <SurfaceProvider level={0}>{children}</SurfaceProvider> : children}
        </ScrollOwner>
      </div>
      {/* The floating head: content scrolls under it, seen through the blur; 8px from the edges, and the
          first item sits that far below it at rest. */}
      {floating && <BlurBand className="p-[var(--sc-pad)]">{header}</BlurBand>}
    </div>
  );
}
