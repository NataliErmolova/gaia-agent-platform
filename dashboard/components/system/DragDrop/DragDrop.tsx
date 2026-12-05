'use client';
import './dragdrop.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefCallback } from 'react';
import { useReducedMotion } from 'framer-motion';
import { affordance, useAiPrimitive, type AiHint } from '@/lib/ai';
import { aiAnchor, aiRef } from '@/components/ui/aiPrimitiveProps';
import { Z } from '../Layers/z';
import { DRAG } from '../motion';
export interface DragItem<T = unknown> {
    id: string;
    type: string;
    label: string;
    data?: T;
}
export interface DropTargetOptions {
    id: string;
    label: string;
    accepts: (item: DragItem) => boolean;
    onDrop: (item: DragItem) => void;
    zone?: 'all' | 'middle' | 'inner';
    hold?: number;
    disabled?: boolean;
}
export interface ReorderOptions {
    id: string;
    items: readonly string[];
    accepts?: (item: DragItem) => boolean;
    onReorder: (next: string[], item: DragItem) => void;
    orientation?: 'vertical' | 'horizontal' | 'grid';
    disabled?: boolean;
}
const START_PX = 5;
const HOLD_MS = 320;
const HOLD_SLOP_PX = 8;
const STILL_PX = 18;
const REORDER_WAIT_MS = 110;
const AREA_SLACK_PX = 16;
const EDGE = { zone: 64, max: 14 };
const REFLOW_MS = DRAG.reflow.ms;
const REFLOW_EASE = DRAG.reflow.ease;
const SETTLE_MS = DRAG.settle.ms;
const SETTLE_EASE = DRAG.settle.ease;
const LIFTED = 'drop-shadow(0 18px 32px rgba(0,0,0,0.18))';
interface Session {
    item: DragItem;
    source: HTMLElement;
    sourceArea: string | null;
    look: 'hide' | 'dim';
    x: number;
    y: number;
    grab: {
        dx: number;
        dy: number;
        width: number;
        height: number;
    };
    over: string | null;
    pending: {
        id: string;
        since: number;
        x: number;
        y: number;
    } | null;
    area: string | null;
    index: number | null;
    candidate: {
        area: string;
        index: number;
        since: number;
    } | null;
    keyboard: boolean;
    settling: boolean;
    reduced: boolean;
}
type Snapshot = {
    item: DragItem | null;
    over: string | null;
    area: string | null;
    index: number | null;
    settling: boolean;
};
const IDLE: Snapshot = { item: null, over: null, area: null, index: null, settling: false };
let session: Session | null = null;
let snapshot: Snapshot = IDLE;
const listeners = new Set<() => void>();
function publish() {
    const next: Snapshot = session
        ? { item: session.item, over: session.over, area: session.area, index: session.index, settling: session.settling }
        : IDLE;
    if (next.item === snapshot.item && next.over === snapshot.over && next.area === snapshot.area && next.index === snapshot.index && next.settling === snapshot.settling)
        return;
    snapshot = next;
    listeners.forEach(l => l());
}
const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
};
export function useDragState(): Snapshot {
    return useSyncExternalStore(subscribe, () => snapshot, () => IDLE);
}
const targets = new Map<string, {
    el: HTMLElement;
    opts: DropTargetOptions;
}>();
const areas = new Map<string, {
    el: HTMLElement;
    opts: ReorderOptions;
}>();
export const dragItemProps = (id: string) => ({ 'data-ds-drag-id': id });
function layoutBox(el: HTMLElement, container: HTMLElement) {
    let left = 0;
    let top = 0;
    let node: HTMLElement | null = el;
    while (node && node !== container) {
        left += node.offsetLeft;
        top += node.offsetTop;
        const parent: Element | null = node.offsetParent;
        if (!(parent instanceof HTMLElement) || (!container.contains(parent) && parent !== container))
            break;
        node = parent;
    }
    return { left, top, width: el.offsetWidth, height: el.offsetHeight };
}
function itemsOf(area: HTMLElement) {
    return Array.from(area.querySelectorAll<HTMLElement>('[data-ds-drag-id]')).filter(el => el.closest('[data-ds-reorder]') === area);
}
function scrollerAt(el: Element | null): HTMLElement | null {
    let node = el instanceof HTMLElement ? el : el?.parentElement ?? null;
    while (node && node !== document.body) {
        const s = getComputedStyle(node);
        if ((/(auto|scroll)/.test(s.overflowY) && node.scrollHeight > node.clientHeight) || (/(auto|scroll)/.test(s.overflowX) && node.scrollWidth > node.clientWidth))
            return node;
        node = node.parentElement;
    }
    return document.scrollingElement as HTMLElement | null;
}
function inZone(r: DOMRect, x: number, y: number, zone: DropTargetOptions['zone']) {
    if (x < r.left || x > r.right || y < r.top || y > r.bottom)
        return false;
    if (zone === 'middle')
        return Math.abs(x - (r.left + r.width / 2)) <= r.width / 4 && Math.abs(y - (r.top + r.height / 2)) <= r.height / 4;
    if (zone === 'inner') {
        const rx = r.width * 0.15;
        const ry = r.height * 0.15;
        return x >= r.left + rx && x <= r.right - rx && y >= r.top + ry && y <= r.bottom - ry;
    }
    return true;
}
function indexAt(area: HTMLElement, carried: string, x: number, y: number, orientation: ReorderOptions['orientation']) {
    const origin = area.getBoundingClientRect();
    const px = x - origin.left + area.scrollLeft;
    const py = y - origin.top + area.scrollTop;
    let n = 0;
    for (const el of itemsOf(area)) {
        if (el.getAttribute('data-ds-drag-id') === carried)
            continue;
        const b = layoutBox(el, area);
        const cx = b.left + b.width / 2;
        const cy = b.top + b.height / 2;
        const before = orientation === 'vertical' ? cy < py
            : orientation === 'horizontal' ? cx < px
                : b.top + b.height <= py ? true : b.top > py ? false : cx < px;
        if (before)
            n++;
    }
    return n;
}
let ghost: {
    host: HTMLDivElement;
    inner: HTMLDivElement;
} | null = null;
function makeGhost(s: Session, reduced: boolean) {
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('data-nested-modal', 'true');
    host.setAttribute('data-ds-drag-ghost', '');
    Object.assign(host.style, {
        position: 'fixed', left: '0', top: '0', width: `${s.grab.width}px`, height: `${s.grab.height}px`,
        zIndex: String(Z.drag), pointerEvents: 'none', willChange: 'transform',
    });
    const inner = document.createElement('div');
    Object.assign(inner.style, {
        width: '100%', height: '100%', transformOrigin: `${s.grab.dx}px ${s.grab.dy}px`,
        transition: reduced ? 'none' : `transform ${DRAG.lift.ms}ms ${SETTLE_EASE}, opacity ${DRAG.lift.ms}ms ${SETTLE_EASE}, filter ${DRAG.lift.ms}ms ${SETTLE_EASE}`,
        transform: 'scale(1)', filter: 'none',
    });
    const copy = s.source.cloneNode(true) as HTMLElement;
    for (const el of [copy, ...Array.from(copy.querySelectorAll('*'))]) {
        for (const { name } of Array.from(el.attributes))
            if (/^(id|name|for|role|tabindex|data-.*|aria-.*)$/.test(name))
                el.removeAttribute(name);
    }
    Object.assign(copy.style, { width: '100%', height: '100%', margin: '0', pointerEvents: 'none', translate: 'none' });
    const own = getComputedStyle(s.source);
    if (isClear(own.backgroundColor)) {
        copy.style.backgroundColor = surfaceUnder(s.source);
        if (parseFloat(own.borderTopLeftRadius) === 0)
            copy.style.borderRadius = '16px';
    }
    inner.appendChild(copy);
    host.appendChild(inner);
    document.body.appendChild(host);
    ghost = { host, inner };
    moveGhost(s);
    requestAnimationFrame(() => {
        if (!ghost)
            return;
        ghost.inner.style.transform = reduced ? 'scale(1)' : `scale(${DRAG.lift.scale})`;
        ghost.inner.style.filter = LIFTED;
    });
}
const isClear = (c: string) => c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
function surfaceUnder(el: HTMLElement) {
    for (let node = el.parentElement; node; node = node.parentElement) {
        const c = getComputedStyle(node).backgroundColor;
        if (!isClear(c))
            return c;
    }
    return getComputedStyle(document.body).backgroundColor;
}
function moveGhost(s: Session) {
    if (ghost)
        ghost.host.style.transform = `translate(${s.x - s.grab.dx}px, ${s.y - s.grab.dy}px)`;
}
function ghostOver(into: boolean, reduced: boolean) {
    if (!ghost)
        return;
    ghost.inner.style.transform = reduced ? 'scale(1)' : `scale(${into ? DRAG.lift.into : DRAG.lift.scale})`;
    ghost.inner.style.opacity = into ? '0.9' : '1';
}
function landGhost(to: DOMRect | null, mode: 'place' | 'into', reduced: boolean, done: () => void) {
    const g = ghost;
    ghost = null;
    if (!g)
        return done();
    const finish = () => {
        g.host.remove();
        done();
    };
    if (!to || reduced) {
        g.host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? DRAG.fade.reduced : DRAG.fade.ms }).finished.then(finish, finish);
        return;
    }
    const s = session!;
    const from = g.host.style.transform;
    const end = mode === 'into'
        ? `translate(${to.left + to.width / 2 - s.grab.dx}px, ${to.top + to.height / 2 - s.grab.dy}px)`
        : `translate(${to.left}px, ${to.top}px)`;
    g.inner.style.transition = `transform ${SETTLE_MS}ms ${SETTLE_EASE}, opacity ${SETTLE_MS}ms ${SETTLE_EASE}, filter ${SETTLE_MS}ms ${SETTLE_EASE}`;
    g.inner.style.filter = 'none';
    g.inner.style.transform = mode === 'into' ? 'scale(0.2)' : 'scale(1)';
    g.inner.style.opacity = mode === 'into' ? '0' : '1';
    if (mode === 'place') {
        g.host.style.width = `${to.width}px`;
        g.host.style.height = `${to.height}px`;
    }
    const a = g.host.animate([{ transform: from }, { transform: end }], { duration: SETTLE_MS, easing: SETTLE_EASE, fill: 'forwards' });
    a.finished.then(finish, finish);
}
let live: HTMLElement | null = null;
function announce(text: string) {
    if (typeof document === 'undefined')
        return;
    if (!live) {
        live = document.createElement('div');
        live.setAttribute('role', 'status');
        live.setAttribute('aria-live', 'polite');
        live.className = 'sr-only';
        document.body.appendChild(live);
    }
    live.textContent = '';
    requestAnimationFrame(() => {
        if (live)
            live.textContent = text;
    });
}
let frame = 0;
function tick() {
    frame = requestAnimationFrame(tick);
    const s = session;
    if (!s || s.keyboard || s.settling)
        return;
    const { x, y } = s;
    const under = document.elementFromPoint(x, y);
    const scroller = scrollerAt(under);
    if (scroller) {
        const r = scroller === document.scrollingElement ? new DOMRect(0, 0, innerWidth, innerHeight) : scroller.getBoundingClientRect();
        const step = (d: number) => EDGE.max * (1 - Math.max(0, d) / EDGE.zone);
        if (y - r.top < EDGE.zone)
            scroller.scrollTop -= step(y - r.top);
        else if (r.bottom - y < EDGE.zone)
            scroller.scrollTop += step(r.bottom - y);
        if (x - r.left < EDGE.zone)
            scroller.scrollLeft -= step(x - r.left);
        else if (r.right - x < EDGE.zone)
            scroller.scrollLeft += step(r.right - x);
    }
    const now = performance.now();
    let spot: {
        id: string;
        opts: DropTargetOptions;
    } | null = null;
    for (let node: Element | null = under; node; node = node.parentElement) {
        const id = node.getAttribute('data-ds-drop');
        if (!id)
            continue;
        const t = targets.get(id);
        if (!t || t.opts.disabled || !t.opts.accepts(s.item) || t.el === s.source || s.source.contains(t.el))
            continue;
        if (!inZone(t.el.getBoundingClientRect(), x, y, t.opts.zone))
            break;
        spot = { id, opts: t.opts };
        break;
    }
    if (spot) {
        const p = s.pending;
        if (!p || p.id !== spot.id || Math.hypot(x - p.x, y - p.y) > STILL_PX)
            s.pending = { id: spot.id, since: now, x, y };
        if (now - s.pending!.since >= (spot.opts.hold ?? 0))
            s.over = spot.id;
        else
            s.over = null;
        ghostOver(s.over !== null, s.reduced);
        if ((spot.opts.hold ?? 0) > 0 || s.over)
            return publish();
    }
    else {
        s.pending = null;
        if (s.over)
            ghostOver(false, s.reduced);
        s.over = null;
    }
    let area: {
        id: string;
        el: HTMLElement;
        opts: ReorderOptions;
    } | null = null;
    for (let node: Element | null = under; node; node = node.parentElement) {
        const id = node.getAttribute('data-ds-reorder');
        if (!id)
            continue;
        const a = areas.get(id);
        if (!a || a.opts.disabled)
            continue;
        const own = a.opts.items.includes(s.item.id);
        if (!own && !a.opts.accepts?.(s.item))
            continue;
        area = { id, ...a };
        break;
    }
    if (!area && s.area) {
        const a = areas.get(s.area);
        if (a) {
            const r = a.el.getBoundingClientRect();
            if (x >= r.left - AREA_SLACK_PX && x <= r.right + AREA_SLACK_PX && y >= r.top - AREA_SLACK_PX && y <= r.bottom + AREA_SLACK_PX)
                area = { id: s.area, ...a };
        }
    }
    if (!area) {
        s.candidate = null;
        s.area = null;
        s.index = null;
        return publish();
    }
    const index = indexAt(area.el, s.item.id, x, y, area.opts.orientation ?? 'grid');
    if (s.area === area.id && s.index === index) {
        s.candidate = null;
        return publish();
    }
    const c = s.candidate;
    if (!c || c.area !== area.id || c.index !== index)
        s.candidate = { area: area.id, index, since: now };
    else if (now - c.since >= REORDER_WAIT_MS || s.area !== area.id) {
        s.area = area.id;
        s.index = index;
        s.candidate = null;
    }
    publish();
}
function areaOf(el: HTMLElement): string | null {
    const a = el.closest('[data-ds-reorder]');
    return a?.getAttribute('data-ds-reorder') ?? null;
}
function begin(s: Session, reduced: boolean) {
    session = s;
    s.source.setAttribute('data-ds-drag-source', s.look);
    if (!s.keyboard) {
        document.body.style.userSelect = 'none';
        makeGhost(s, reduced);
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(tick);
    }
    publish();
}
function end(commit: boolean, reduced: boolean) {
    const s = session;
    if (!s || s.settling)
        return;
    cancelAnimationFrame(frame);
    document.body.style.userSelect = '';
    s.settling = true;
    publish();
    const clear = () => {
        s.source.removeAttribute('data-ds-drag-source');
        document.querySelectorAll('[data-ds-drag-source]').forEach(el => el.removeAttribute('data-ds-drag-source'));
        if (session === s)
            session = null;
        publish();
    };
    const spot = commit && s.over ? targets.get(s.over) : null;
    if (spot) {
        const box = spot.el.getBoundingClientRect();
        spot.opts.onDrop(s.item);
        announce(`${s.item.label} dropped on ${spot.opts.label}`);
        return landGhost(box, 'into', reduced, clear);
    }
    const area = commit && s.area && s.index !== null ? areas.get(s.area) : null;
    if (area) {
        const others = area.opts.items.filter(id => id !== s.item.id);
        const next = [...others.slice(0, s.index!), s.item.id, ...others.slice(s.index!)];
        const changed = next.join('\u0000') !== area.opts.items.join('\u0000');
        if (changed) {
            area.opts.onReorder(next, s.item);
            announce(`${s.item.label} moved to position ${s.index! + 1} of ${next.length}`);
        }
        requestAnimationFrame(() => requestAnimationFrame(() => {
            const el = Array.from(document.querySelectorAll<HTMLElement>(`[data-ds-drag-id="${CSS.escape(s.item.id)}"]`)).find(e => e.isConnected);
            let box: DOMRect | null = null;
            if (el) {
                const r = el.getBoundingClientRect();
                const [tx = 0, ty = 0] = (getComputedStyle(el).translate.match(/-?[\d.]+/g) ?? []).map(Number);
                box = new DOMRect(r.left - tx, r.top - ty, r.width, r.height);
            }
            landGhost(box, 'place', reduced, clear);
        }));
        return;
    }
    announce(commit ? `${s.item.label} not moved` : `Move of ${s.item.label} cancelled`);
    const back = s.source.isConnected ? s.source.getBoundingClientRect() : null;
    landGhost(back, 'place', reduced, clear);
}
export interface DraggableOptions<T> {
    item: DragItem<T>;
    disabled?: boolean;
    touch?: 'hold' | 'none';
    source?: 'hide' | 'dim';
    ai?: AiHint;
}
const isTextEntry = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type)));
function spotsFor(item: DragItem) {
    return [...targets.entries()]
        .filter(([, t]) => !t.opts.disabled && t.opts.accepts(item) && t.el.isConnected)
        .sort(([, a], [, b]) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
        .map(([id, t]) => ({ id, ...t }));
}
export function useDraggable<T>({ item, disabled = false, touch = 'hold', source, ai }: DraggableOptions<T>) {
    const reduced = useReducedMotion() ?? false;
    const el = useRef<HTMLElement | null>(null);
    const itemRef = useRef(item);
    itemRef.current = item;
    const state = useDragState();
    const dragging = state.item?.id === item.id;
    const picking = useRef<{
        spots: ReturnType<typeof spotsFor>;
        at: number;
    } | null>(null);
    const start = (s: Pick<Session, 'item' | 'x' | 'y' | 'grab' | 'keyboard'>) => {
        const node = el.current!;
        const sourceArea = areaOf(node);
        const from = sourceArea ? areas.get(sourceArea)?.opts.items.indexOf(s.item.id) ?? -1 : -1;
        begin({
            ...s, source: node, sourceArea, look: source ?? (sourceArea ? 'hide' : 'dim'), over: null, pending: null,
            area: from >= 0 ? sourceArea : null, index: from >= 0 ? from : null, candidate: null, settling: false, reduced,
        }, reduced);
    };
    const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
        if (disabled || e.button !== 0 || session || isTextEntry(e.target))
            return;
        const byFinger = e.pointerType !== 'mouse';
        if (byFinger && touch === 'none')
            return;
        const node = e.currentTarget;
        el.current = node;
        const sx = e.clientX;
        const sy = e.clientY;
        let lx = sx;
        let ly = sy;
        let lifted = false;
        const box = node.getBoundingClientRect();
        const lift = () => {
            lifted = true;
            start({ item: itemRef.current, x: lx, y: ly, grab: { dx: sx - box.left, dy: sy - box.top, width: box.width, height: box.height }, keyboard: false });
        };
        let hold: number | undefined = byFinger
            ? window.setTimeout(() => {
                hold = undefined;
                navigator.vibrate?.(10);
                lift();
            }, HOLD_MS)
            : undefined;
        const onMove = (m: PointerEvent) => {
            lx = m.clientX;
            ly = m.clientY;
            if (!lifted) {
                const d = Math.hypot(lx - sx, ly - sy);
                if (byFinger) {
                    if (d >= HOLD_SLOP_PX)
                        done(false);
                    return;
                }
                if (d < START_PX)
                    return;
                lift();
            }
            if (session && !session.settling) {
                session.x = lx;
                session.y = ly;
                moveGhost(session);
            }
        };
        const blockScroll = (t: TouchEvent) => {
            if (lifted)
                t.preventDefault();
        };
        const onKey = (k: KeyboardEvent) => {
            if (k.key === 'Escape' && lifted) {
                k.preventDefault();
                k.stopPropagation();
                done(false);
            }
        };
        const onUp = () => done(true);
        const onCancel = () => done(false);
        function done(commit: boolean) {
            if (hold !== undefined)
                window.clearTimeout(hold);
            hold = undefined;
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onCancel);
            document.removeEventListener('keydown', onKey, true);
            document.removeEventListener('touchmove', blockScroll);
            if (!lifted)
                return;
            const swallow = (c: MouseEvent) => {
                c.stopPropagation();
                c.preventDefault();
            };
            window.addEventListener('click', swallow, { capture: true, once: true });
            setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
            end(commit, reduced);
        }
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointercancel', onCancel);
        document.addEventListener('keydown', onKey, true);
        document.addEventListener('touchmove', blockScroll, { passive: false });
    };
    const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
        if (disabled || isTextEntry(e.target))
            return;
        const node = e.currentTarget;
        el.current = node;
        const pick = picking.current;
        if (pick) {
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') {
                picking.current = null;
                if (session)
                    session.over = null;
                end(false, true);
            }
            else if (e.key === 'Enter' || e.key === ' ') {
                picking.current = null;
                end(true, true);
            }
            else if (/^Arrow/.test(e.key) && pick.spots.length) {
                pick.at = (pick.at + (e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1) + pick.spots.length) % pick.spots.length;
                const spot = pick.spots[pick.at];
                session!.over = spot.id;
                spot.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                announce(`${spot.opts.label}. Enter to drop, Escape to cancel.`);
                publish();
            }
            return;
        }
        if (!e.altKey || session)
            return;
        if (e.key.toLowerCase() === 'm') {
            const spots = spotsFor(itemRef.current).filter(s => s.el !== node && !node.contains(s.el));
            if (!spots.length)
                return;
            e.preventDefault();
            const box = node.getBoundingClientRect();
            start({ item: itemRef.current, x: box.left, y: box.top, grab: { dx: 0, dy: 0, width: box.width, height: box.height }, keyboard: true });
            picking.current = { spots, at: 0 };
            session!.over = spots[0].id;
            announce(`Moving ${itemRef.current.label}. ${spots[0].opts.label}. Arrows choose, Enter drops, Escape cancels.`);
            publish();
            return;
        }
        const areaId = areaOf(node);
        const a = areaId ? areas.get(areaId) : null;
        if (!a)
            return;
        const from = a.opts.items.indexOf(itemRef.current.id);
        if (from < 0)
            return;
        const last = a.opts.items.length - 1;
        const back = a.opts.orientation === 'vertical' ? e.key === 'ArrowUp' : e.key === 'ArrowLeft' || e.key === 'ArrowUp';
        const fwd = a.opts.orientation === 'vertical' ? e.key === 'ArrowDown' : e.key === 'ArrowRight' || e.key === 'ArrowDown';
        const to = back ? from - 1 : fwd ? from + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
        if (to === null)
            return;
        e.preventDefault();
        e.stopPropagation();
        if (to < 0 || to > last || to === from)
            return;
        const next = a.opts.items.filter(id => id !== itemRef.current.id);
        next.splice(to, 0, itemRef.current.id);
        a.opts.onReorder(next, itemRef.current);
        announce(`${itemRef.current.label} moved to position ${to + 1} of ${last + 1}`);
        requestAnimationFrame(() => {
            if (node.isConnected && document.activeElement !== node)
                node.focus();
        });
    };
    const onBlur = () => {
        if (!picking.current)
            return;
        picking.current = null;
        if (session)
            session.over = null;
        end(false, true);
    };
    const spotLabels = ai ? spotsFor(item).map(s => s.opts.label).slice(0, 80) : [];
    const binding = useAiPrimitive<HTMLElement>({
        primitive: 'container',
        type: 'draggable',
        affordances: ai
            ? [
                affordance({
                    name: 'move',
                    kind: 'invoke',
                    effect: ai.effect || 'update',
                    description: ai.description || `Move ${item.label} to a place (to: one of the spots) or a position in its list`,
                    params: {
                        type: 'object',
                        properties: {
                            ...(spotLabels.length ? { to: { type: 'string', enum: spotLabels } } : {}),
                            position: { type: 'integer', minimum: 1 },
                        },
                    },
                }),
            ]
            : [],
        onInvoke: (name, args) => {
            if (name !== 'move')
                return;
            const a = (args ?? {}) as {
                to?: unknown;
                position?: unknown;
            };
            if (typeof a.to === 'string') {
                const spot = spotsFor(itemRef.current).find(s => s.opts.label === a.to);
                spot?.opts.onDrop(itemRef.current);
                return;
            }
            const pos = Number(a.position);
            const areaId = el.current ? areaOf(el.current) : null;
            const area = areaId ? areas.get(areaId) : null;
            if (!area || !Number.isFinite(pos))
                return;
            const next = area.opts.items.filter(id => id !== itemRef.current.id);
            next.splice(Math.max(0, Math.min(next.length, pos - 1)), 0, itemRef.current.id);
            area.opts.onReorder(next, itemRef.current);
        },
    }, ai ? ai : false);
    const ref: RefCallback<HTMLElement> = useCallback((node: HTMLElement | null) => {
        el.current = node;
        aiRef(binding)?.(node as never);
    }, [binding.ref]);
    return {
        ref,
        dragging,
        props: {
            ref,
            onPointerDown,
            onKeyDown,
            onBlur,
            'data-ds-draggable': disabled ? undefined : '',
            'aria-roledescription': disabled ? undefined : 'draggable',
            'aria-keyshortcuts': disabled ? undefined : 'Alt+M Alt+ArrowUp Alt+ArrowDown',
            ...(ai ? aiAnchor(binding.props) : {}),
        },
    };
}
export function useDropTarget(opts: DropTargetOptions) {
    const optsRef = useRef(opts);
    optsRef.current = opts;
    const state = useDragState();
    const elRef = useRef<HTMLElement | null>(null);
    const ref: RefCallback<HTMLElement> = useCallback((node: HTMLElement | null) => {
        const id = optsRef.current.id;
        if (elRef.current && targets.get(id)?.el === elRef.current)
            targets.delete(id);
        elRef.current = node;
        if (node)
            targets.set(id, { el: node, get opts() { return optsRef.current; } });
    }, [opts.id]);
    useEffect(() => () => {
        const t = targets.get(opts.id);
        if (t && t.el === elRef.current)
            targets.delete(opts.id);
    }, [opts.id]);
    const active = !!state.item && !opts.disabled && opts.accepts(state.item);
    return {
        ref,
        over: state.over === opts.id,
        active,
        props: { ref, 'data-ds-drop': opts.id, 'data-ds-drop-over': state.over === opts.id ? '' : undefined, 'data-ds-drop-active': active ? '' : undefined },
    };
}
export function dropTargetProps(opts: DropTargetOptions) {
    return {
        'data-ds-drop': opts.id,
        ref: (node: HTMLElement | null) => {
            if (!node)
                return;
            const entry = { el: node, opts };
            targets.set(opts.id, entry);
            return () => {
                if (targets.get(opts.id) === entry)
                    targets.delete(opts.id);
            };
        },
    };
}
export function useReorder(opts: ReorderOptions) {
    const optsRef = useRef(opts);
    optsRef.current = opts;
    const state = useDragState();
    const reduced = useReducedMotion() ?? false;
    const elRef = useRef<HTMLElement | null>(null);
    const ref: RefCallback<HTMLElement> = useCallback((node: HTMLElement | null) => {
        const id = optsRef.current.id;
        if (elRef.current && areas.get(id)?.el === elRef.current)
            areas.delete(id);
        elRef.current = node;
        if (node)
            areas.set(id, { el: node, get opts() { return optsRef.current; } });
    }, [opts.id]);
    useEffect(() => () => {
        const a = areas.get(opts.id);
        if (a && a.el === elRef.current)
            areas.delete(opts.id);
    }, [opts.id]);
    const itemsKey = opts.items.join('\u0000');
    const here = !!state.item && state.area === opts.id && state.index !== null;
    const own = !!state.item && opts.items.includes(state.item.id);
    const order = useMemo(() => {
        const base = itemsKey ? itemsKey.split('\u0000') : [];
        if (!here || !own)
            return base;
        const rest = base.filter(id => id !== state.item!.id);
        rest.splice(Math.min(state.index!, rest.length), 0, state.item!.id);
        return rest;
    }, [itemsKey, here, own, state.item, state.index]);
    const drawn = useRef(new Map<string, {
        left: number;
        top: number;
    }>());
    const measure = () => {
        const area = elRef.current;
        if (!area)
            return;
        const origin = area.getBoundingClientRect();
        const m = new Map<string, {
            left: number;
            top: number;
        }>();
        for (const el of itemsOf(area)) {
            const r = el.getBoundingClientRect();
            m.set(el.getAttribute('data-ds-drag-id')!, { left: r.left - origin.left, top: r.top - origin.top });
        }
        drawn.current = m;
    };
    const dragging = !!state.item;
    useEffect(() => {
        if (!dragging)
            return;
        let f = 0;
        const loop = () => {
            measure();
            f = requestAnimationFrame(loop);
        };
        f = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(f);
    }, [dragging]);
    const orderKey = order.join('\u0000') + (here && !own ? `|gap${state.index}` : '');
    useLayoutEffect(() => {
        const area = elRef.current;
        if (!area)
            return;
        const was = drawn.current;
        const origin = area.getBoundingClientRect();
        if (!reduced) {
            for (const el of itemsOf(area)) {
                const id = el.getAttribute('data-ds-drag-id')!;
                const from = was.get(id);
                if (!from)
                    continue;
                for (const running of el.getAnimations())
                    if (!('animationName' in running))
                        running.cancel();
                const r = el.getBoundingClientRect();
                const dx = from.left - (r.left - origin.left);
                const dy = from.top - (r.top - origin.top);
                if (Math.abs(dx) < 1 && Math.abs(dy) < 1)
                    continue;
                el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { duration: REFLOW_MS, easing: REFLOW_EASE });
            }
        }
        measure();
    }, [orderKey, reduced]);
    return {
        ref,
        order,
        incoming: here && !own ? state.item : null,
        gapAt: here && !own ? state.index : null,
        props: { ref, 'data-ds-reorder': opts.id },
    };
}
