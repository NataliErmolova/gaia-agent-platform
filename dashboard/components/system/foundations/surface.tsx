'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

/*
  The Surface context: which layer a part is drawn on, so containers pick their shade from where they
  sit instead of from a guess (CONVENTIONS.md section 4).

    level 0  ground     the page and window body, the darker layer           bg-bg-solid-base
    level 1  panel      a card on the ground (PanelCard raised, Section)     bg-bg-solid-primary + ring + depth-3
    level 2  container  a block inside a panel (FieldList lines, a well)     bg-bg-opacity-base-tertiary + ring
    level 3  row        one row inside a container (FieldRow, ListRow)       bg-bg-solid-primary

  `inverted` swaps the shades for a region (the Products window first): in dark mode panels become the
  darker layer and their containers gray, in light mode containers turn solid gray. It is the same
  swap `.ds-layers-inverted` always did (tokens/semantic.css), now carried by <SurfaceScope inverted>,
  which also tells every part below that the region is inverted. `.ds-layers-inverted` keeps working
  for old code; new code uses <SurfaceScope inverted>.

  Containers step one level from their parent. Explicit props (`surface`, `level`) always win.
*/

export type SurfaceLevel = 0 | 1 | 2 | 3;

export interface SurfaceValue {
  level: SurfaceLevel;
  inverted: boolean;
  /**
   * Whether containers below infer their shade from this level (child = parent + 1). True inside a
   * <SurfaceScope> (new code). False in trees that never declared a scope, so parts that existed
   * before the context keep exactly the look they had (a PanelCard defaults to `raised`).
   */
  auto: boolean;
}

/** What a part sees with no provider above it: the ground, not inverted, no inference. */
const ROOT: SurfaceValue = { level: 0, inverted: false, auto: false };

export const SurfaceContext = createContext<SurfaceValue>(ROOT);

/** The surface this part is drawn on. */
export function useSurface(): SurfaceValue {
  return useContext(SurfaceContext);
}

/** One level deeper than `level`, capped at the row level. */
export function nextLevel(level: SurfaceLevel): SurfaceLevel {
  return (level >= 3 ? 3 : level + 1) as SurfaceLevel;
}

/**
 * The background of each level, in one place. Today's exact classes (the website tokens, so the
 * `inverted` swap of those tokens keeps applying to them). Shape (corners, ring, shadow) belongs to the
 * component; only the fill depends on the level.
 */
export const SURFACE_FILL: Record<SurfaceLevel, string> = {
  0: 'bg-bg-solid-base',
  1: 'bg-bg-solid-primary',
  2: 'bg-bg-opacity-base-tertiary',
  3: 'bg-bg-solid-primary',
};

/**
 * The full look of each layer as the system draws it today. `ds-ring` is the system's gradient edge
 * (tokens/semantic.css): the same ring as the global `border-gradient-v2`, without its forced
 * `position: relative` and `border: none !important`, so a part that carries it positions itself.
 */
export const SURFACE_CLASS = {
  /** Level 0: the page and window body. */
  ground: 'bg-bg-solid-base',
  /** Level 1: a card on the ground (PanelCard `raised`, Section, Surface `card`). */
  panel: 'relative rounded-4xl ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-raised)]',
  /** Level 2, the recessed well: PanelCard `base`, the Widget Chat columns. */
  well: 'relative rounded-3xl ds-ring bg-[var(--sys-well-fill)] [box-shadow:var(--sys-shadow-card)]',
  /** Level 2, a block of rows inside a panel: FieldList `lines`. */
  container: 'relative rounded-[var(--ds-radius-6xl)] ds-ring bg-[var(--sys-field-list-fill)] [box-shadow:var(--sys-shadow-card)]',
  /** Level 3: one row inside a container (FieldRow, ListRow). */
  row: 'rounded-[20px] bg-bg-solid-primary',
} as const;

export type SurfaceRole = keyof typeof SURFACE_CLASS;

/** The role a level is drawn with (level 2 is the container; a well is chosen explicitly). */
export const LEVEL_ROLE: Record<SurfaceLevel, SurfaceRole> = { 0: 'ground', 1: 'panel', 2: 'container', 3: 'row' };

/**
 * The attribute that applies the inverted token swap to an element (tokens/semantic.css). `true`
 * inverts the region, `false` restores the theme's own shades inside an inverted one.
 */
export function invertedAttr(inverted: boolean | undefined): { 'data-ds-inverted'?: 'true' | 'false' } {
  return inverted === undefined ? {} : { 'data-ds-inverted': inverted ? 'true' : 'false' };
}

/**
 * Context only, no element: what a container gives its children (`level` it draws, inherited
 * `inverted` unless overridden). For system components; apps use <SurfaceScope>.
 */
export function SurfaceProvider({ level, inverted, auto, children }: { level?: SurfaceLevel; inverted?: boolean; auto?: boolean; children: ReactNode }) {
  const parent = useSurface();
  const nextLevelValue = level ?? parent.level;
  const nextInverted = inverted ?? parent.inverted;
  const nextAuto = auto ?? parent.auto;
  const value = useMemo<SurfaceValue>(() => ({ level: nextLevelValue, inverted: nextInverted, auto: nextAuto }), [nextLevelValue, nextInverted, nextAuto]);
  return <SurfaceContext.Provider value={value}>{children}</SurfaceContext.Provider>;
}

export interface SurfaceScopeProps {
  /** The level the region's own background is (0 ground, 1 panel, 2 container, 3 row). Default: the parent's. */
  level?: SurfaceLevel;
  /**
   * Invert the region's layers (dark panels, gray containers). Renders a `display: contents` wrapper
   * that carries the token swap, so the region's layout is untouched. `false` restores the theme's
   * shades inside an inverted region.
   */
  inverted?: boolean;
  children: ReactNode;
}

/**
 * Declares the surface of a region. Containers inside step one level from it, so nested shades are
 * always right; `inverted` swaps the layers for the whole region. Use it once at an app's root
 * (`<SurfaceScope level={0}>`) and wherever a region is inverted.
 */
export function SurfaceScope({ level, inverted, children }: SurfaceScopeProps) {
  const provided = (
    <SurfaceProvider level={level} inverted={inverted} auto>
      {children}
    </SurfaceProvider>
  );
  if (inverted === undefined) return provided;
  // No data-ds-component on purpose: the wrapper has no box and must not opt the region into
  // system-root rules (hidden scrollbars, the global CSS guards) that it did not have before.
  return (
    <div data-ds-surface-scope="" {...invertedAttr(inverted)} style={{ display: 'contents' }}>
      {provided}
    </div>
  );
}
