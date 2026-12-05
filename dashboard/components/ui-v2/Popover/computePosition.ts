export type FloatingSide = 'bottom' | 'top';
export type FloatingAlign = 'start' | 'end';
export interface Rect {
    top: number;
    left: number;
    right: number;
    bottom: number;
}
export interface FloatingOptions {
    side?: FloatingSide;
    align?: FloatingAlign;
    offset?: number;
    padding?: number;
    maxHeight?: number;
    minHeight?: number;
    flip?: boolean;
}
export interface FloatingPosition {
    top: number;
    left: number;
    maxHeight: number;
    side: FloatingSide;
    hidden: boolean;
}
export function computeFloatingPosition(anchor: Rect, content: {
    width: number;
    height: number;
}, boundary: Rect, { side = 'bottom', align = 'start', offset = 8, padding = 12, maxHeight = 360, minHeight = 120, flip = true }: FloatingOptions = {}): FloatingPosition {
    const hidden = anchor.bottom < boundary.top || anchor.top > boundary.bottom || anchor.right < boundary.left || anchor.left > boundary.right;
    const below = boundary.bottom - padding - (anchor.bottom + offset);
    const above = anchor.top - offset - (boundary.top + padding);
    const wanted = Math.min(content.height, maxHeight);
    let chosen: FloatingSide = side;
    const preferredSpace = side === 'bottom' ? below : above;
    const otherSpace = side === 'bottom' ? above : below;
    if (flip && preferredSpace < wanted && otherSpace > preferredSpace)
        chosen = side === 'bottom' ? 'top' : 'bottom';
    const space = chosen === 'bottom' ? below : above;
    const height = Math.max(Math.min(wanted, space), Math.min(minHeight, wanted));
    const top = chosen === 'bottom' ? anchor.bottom + offset : anchor.top - offset - height;
    const rawLeft = align === 'start' ? anchor.left : anchor.right - content.width;
    const minLeft = boundary.left + padding;
    const maxLeft = boundary.right - padding - content.width;
    const left = maxLeft < minLeft ? minLeft : Math.min(Math.max(rawLeft, minLeft), maxLeft);
    return { top, left, maxHeight: Math.max(0, Math.min(maxHeight, Math.max(space, Math.min(minHeight, wanted)))), side: chosen, hidden };
}
export function clippingRect(el: HTMLElement): Rect {
    let rect: Rect = { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight };
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        const clips = /(auto|scroll|hidden|clip)/.test(`${style.overflow}${style.overflowX}${style.overflowY}`);
        if (!clips)
            continue;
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
