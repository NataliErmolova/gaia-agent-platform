/**
 * Where to put a floating layer (menu, popover) next to its anchor, inside a boundary.
 *
 * Pure geometry so it can be unit-tested: the hook feeds it live rects. The layer gets a max-height
 * that fits the space on the chosen side, so long lists scroll inside the layer instead of pushing the
 * page; it flips to the other side when that has more room, and is clamped horizontally.
 */

export type FloatingSide = 'bottom' | 'top';
export type FloatingAlign = 'start' | 'end';

export interface Rect {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export interface FloatingOptions {
  /** Preferred side; flips when the other side has more room for the content. */
  side?: FloatingSide;
  align?: FloatingAlign;
  /** Gap between anchor and layer. */
  offset?: number;
  /** Keep this far from the boundary edges. */
  padding?: number;
  /** Upper bound for the layer height regardless of space. */
  maxHeight?: number;
  /** Never shrink below this; below it, prefer the roomier side even if the content overflows. */
  minHeight?: number;
  /** Allow switching to the other side when it has more room (default true). */
  flip?: boolean;
}

export interface FloatingPosition {
  top: number;
  left: number;
  maxHeight: number;
  side: FloatingSide;
  /** The anchor is outside the boundary (scrolled away); hide the layer. */
  hidden: boolean;
}

export function computeFloatingPosition(
  anchor: Rect,
  content: { width: number; height: number },
  boundary: Rect,
  { side = 'bottom', align = 'start', offset = 8, padding = 12, maxHeight = 360, minHeight = 120, flip = true }: FloatingOptions = {}
): FloatingPosition {
  const hidden =
    anchor.bottom < boundary.top || anchor.top > boundary.bottom || anchor.right < boundary.left || anchor.left > boundary.right;

  const below = boundary.bottom - padding - (anchor.bottom + offset);
  const above = anchor.top - offset - (boundary.top + padding);
  const wanted = Math.min(content.height, maxHeight);

  let chosen: FloatingSide = side;
  const preferredSpace = side === 'bottom' ? below : above;
  const otherSpace = side === 'bottom' ? above : below;
  if (flip && preferredSpace < wanted && otherSpace > preferredSpace) chosen = side === 'bottom' ? 'top' : 'bottom';

  const space = chosen === 'bottom' ? below : above;
  const height = Math.max(Math.min(wanted, space), Math.min(minHeight, wanted));
  const top = chosen === 'bottom' ? anchor.bottom + offset : anchor.top - offset - height;

  const rawLeft = align === 'start' ? anchor.left : anchor.right - content.width;
  const minLeft = boundary.left + padding;
  const maxLeft = boundary.right - padding - content.width;
  const left = maxLeft < minLeft ? minLeft : Math.min(Math.max(rawLeft, minLeft), maxLeft);

  return { top, left, maxHeight: Math.max(0, Math.min(maxHeight, Math.max(space, Math.min(minHeight, wanted)))), side: chosen, hidden };
}

/** The visible area an element can be seen in: viewport ∩ every ancestor that clips overflow. */
export function clippingRect(el: HTMLElement): Rect {
  let rect: Rect = { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight };
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    const clips = /(auto|scroll|hidden|clip)/.test(`${style.overflow}${style.overflowX}${style.overflowY}`);
    if (!clips) continue;
    const r = node.getBoundingClientRect();
    rect = {
      top: Math.max(rect.top, r.top),
      left: Math.max(rect.left, r.left),
      right: Math.min(rect.right, r.right),
      bottom: Math.min(rect.bottom, r.bottom),
    };
  }
  return rect;
}
