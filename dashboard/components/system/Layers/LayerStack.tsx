'use client';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { ReactNode, RefObject } from 'react';
import { isGlobalOverlayTarget } from '@/lib/utils/globalOverlay';
import { layerZ } from './z';
export type LayerKind = 'dialog' | 'sheet' | 'popover' | 'layover' | 'inline';
export type DismissReason = 'escape' | 'outside';
export interface LayerOptions {
    open: boolean;
    kind?: LayerKind;
    refs?: ReadonlyArray<RefObject<Element | null>>;
    contains?: (target: Node) => boolean;
    onDismiss?: (reason: DismissReason) => void;
    onEscape?: () => boolean;
    dismissOnEscape?: boolean;
    dismissOnOutside?: boolean;
    trapFocus?: boolean;
    lockScroll?: boolean;
    initialFocus?: 'first' | 'container' | 'none' | (() => HTMLElement | null);
    returnFocus?: boolean | (() => HTMLElement | null | undefined);
}
export interface LayerHandle {
    id: string;
    registered: boolean;
    index: number;
    isTop: boolean;
    zIndex: number;
    layerProps: {
        'data-nested-modal': 'true';
        'data-layer-id': string;
        'data-layer-kind'?: LayerKind;
    };
}
interface Entry {
    id: string;
    parent: string | null;
    opts: {
        current: LayerOptions;
    };
    returnTo: HTMLElement | null;
    lastReason: DismissReason | null;
}
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function focusables(root: Element): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => el.offsetParent !== null || el === document.activeElement);
}
function rootOf(entry: Entry): HTMLElement | null {
    const first = entry.opts.current.refs?.[0]?.current;
    return first instanceof HTMLElement ? first : null;
}
function inside(entry: Entry, target: Node): boolean {
    const o = entry.opts.current;
    if (o.refs?.some(r => r.current?.contains(target)))
        return true;
    return !!o.contains?.(target);
}
function passthrough(target: Node): boolean {
    const el = target instanceof Element ? target : target.parentElement;
    if (!el)
        return false;
    return !!el.closest('[data-portal-dropdown="true"]') || isGlobalOverlayTarget(el);
}
function reactListensOn(node: object): boolean {
    return Object.keys(node).some(k => k.startsWith('_reactListening'));
}
export class LayerStackStore {
    private layers: Entry[] = [];
    private parentOf = new Map<string, string | null>();
    private snapshot: readonly Entry[] = [];
    private listeners = new Set<() => void>();
    private installed = false;
    private locked: {
        overflow: string;
        paddingRight: string;
    } | null = null;
    subscribe = (fn: () => void) => {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    };
    getSnapshot = () => this.snapshot;
    private emit() {
        this.snapshot = this.layers.slice();
        this.applyScrollLock();
        this.listeners.forEach(fn => fn());
    }
    private isAncestor(ancestor: string, id: string): boolean {
        let p = this.parentOf.get(id) ?? null;
        for (let guard = 0; p && guard < 64; guard++) {
            if (p === ancestor)
                return true;
            p = this.parentOf.get(p) ?? null;
        }
        return false;
    }
    add(entry: Entry) {
        this.install();
        this.parentOf.set(entry.id, entry.parent);
        const at = this.layers.findIndex(l => this.isAncestor(entry.id, l.id));
        if (at >= 0)
            this.layers.splice(at, 0, entry);
        else
            this.layers.push(entry);
        this.emit();
    }
    remove(id: string) {
        const i = this.layers.findIndex(l => l.id === id);
        if (i < 0)
            return;
        const [entry] = this.layers.splice(i, 1);
        this.parentOf.delete(id);
        this.emit();
        this.returnFocus(entry);
    }
    top(): Entry | undefined {
        return this.layers[this.layers.length - 1];
    }
    private returnFocus(entry: Entry) {
        const o = entry.opts.current;
        if (o.returnFocus === false || entry.lastReason === 'outside' || typeof document === 'undefined')
            return;
        const active = document.activeElement;
        const root = rootOf(entry);
        if (active && active !== document.body && !(root && root.contains(active)))
            return;
        const target = typeof o.returnFocus === 'function' ? o.returnFocus() : entry.returnTo;
        if (target && target.isConnected)
            target.focus({ preventScroll: true });
    }
    private applyScrollLock() {
        if (typeof document === 'undefined')
            return;
        const want = this.layers.some(l => l.opts.current.lockScroll);
        const html = document.documentElement;
        if (want && !this.locked) {
            const gutter = window.innerWidth - html.clientWidth;
            this.locked = { overflow: html.style.overflow, paddingRight: document.body.style.paddingRight };
            html.style.overflow = 'hidden';
            if (gutter > 0)
                document.body.style.paddingRight = `${gutter}px`;
        }
        else if (!want && this.locked) {
            html.style.overflow = this.locked.overflow;
            document.body.style.paddingRight = this.locked.paddingRight;
            this.locked = null;
        }
    }
    private onKeyDown = (e: KeyboardEvent) => {
        const top = this.top();
        if (!top)
            return;
        const o = top.opts.current;
        if (e.key === 'Escape') {
            if (e.defaultPrevented || e.isComposing)
                return;
            e.preventDefault();
            e.stopImmediatePropagation();
            if (o.onEscape?.())
                return;
            if (o.dismissOnEscape === false || !o.onDismiss)
                return;
            top.lastReason = 'escape';
            o.onDismiss('escape');
            return;
        }
        if (e.key === 'Tab' && o.trapFocus && !e.defaultPrevented) {
            const root = rootOf(top);
            const active = document.activeElement;
            if (!root || !active || !(root === active || root.contains(active)))
                return;
            const list = focusables(root);
            if (!list.length) {
                e.preventDefault();
                return;
            }
            const first = list[0];
            const last = list[list.length - 1];
            if (e.shiftKey && (active === first || active === root)) {
                e.preventDefault();
                last.focus();
            }
            else if (!e.shiftKey && active === last) {
                e.preventDefault();
                first.focus();
            }
        }
    };
    private onPointerDown = (e: PointerEvent) => {
        const top = this.top();
        if (!top)
            return;
        const o = top.opts.current;
        if (o.dismissOnOutside === false || !o.onDismiss)
            return;
        const target = e.target as Node | null;
        if (!target || inside(top, target) || passthrough(target))
            return;
        top.lastReason = 'outside';
        o.onDismiss('outside');
    };
    install() {
        if (this.installed || typeof document === 'undefined')
            return;
        this.installed = true;
        document.addEventListener('keydown', this.onKeyDown);
        document.addEventListener('pointerdown', this.onPointerDown, true);
    }
    uninstall() {
        if (!this.installed)
            return;
        this.installed = false;
        document.removeEventListener('keydown', this.onKeyDown);
        document.removeEventListener('pointerdown', this.onPointerDown, true);
    }
}
let globalStore: LayerStackStore | null = null;
function getGlobalStore(): LayerStackStore {
    globalStore ??= new LayerStackStore();
    return globalStore;
}
if (typeof document !== 'undefined' && reactListensOn(document))
    getGlobalStore().install();
const StoreContext = createContext<LayerStackStore | null>(null);
const ParentContext = createContext<string | null>(null);
export function LayerStackProvider({ children }: {
    children: ReactNode;
}) {
    const store = useRef<LayerStackStore | null>(null);
    store.current ??= new LayerStackStore();
    useEffect(() => {
        const s = store.current!;
        s.install();
        return () => s.uninstall();
    }, []);
    return <StoreContext.Provider value={store.current}>{children}</StoreContext.Provider>;
}
export function LayerScope({ layer, children }: {
    layer: Pick<LayerHandle, 'id'>;
    children: ReactNode;
}) {
    return <ParentContext.Provider value={layer.id}>{children}</ParentContext.Provider>;
}
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const EMPTY: readonly Entry[] = [];
export function useLayer(options: LayerOptions): LayerHandle {
    const store = useContext(StoreContext) ?? getGlobalStore();
    if (typeof document !== 'undefined')
        store.install();
    const parent = useContext(ParentContext);
    const id = useId();
    const opts = useRef(options);
    opts.current = options;
    const { open } = options;
    useIsoLayoutEffect(() => {
        if (!open)
            return;
        const active = document.activeElement;
        store.add({ id, parent, opts, returnTo: active instanceof HTMLElement ? active : null, lastReason: null });
        return () => store.remove(id);
    }, [open, store, id, parent]);
    const layers = useSyncExternalStore(store.subscribe, store.getSnapshot, () => EMPTY);
    const index = layers.findIndex(l => l.id === id);
    const lastZ = useRef(layerZ(layers.length));
    if (index >= 0)
        lastZ.current = layerZ(index);
    else if (open)
        lastZ.current = layerZ(layers.length);
    useEffect(() => {
        const how = opts.current.initialFocus ?? 'none';
        if (!open || how === 'none')
            return;
        let raf = 0;
        let tries = 0;
        const tick = () => {
            const root = opts.current.refs?.[0]?.current;
            if (!(root instanceof HTMLElement)) {
                if (tries++ < 6)
                    raf = requestAnimationFrame(tick);
                return;
            }
            if (root.contains(document.activeElement))
                return;
            const target = typeof how === 'function' ? how() : how === 'first' ? focusables(root)[0] ?? root : root;
            target?.focus({ preventScroll: true });
        };
        tick();
        return () => cancelAnimationFrame(raf);
    }, [open]);
    return {
        id,
        registered: index >= 0,
        index,
        isTop: index >= 0 && index === layers.length - 1,
        zIndex: lastZ.current,
        layerProps: { 'data-nested-modal': 'true', 'data-layer-id': id, ...(options.kind ? { 'data-layer-kind': options.kind } : {}) },
    };
}
export function useLayerStackIds(): string[] {
    const store = useContext(StoreContext) ?? getGlobalStore();
    const layers = useSyncExternalStore(store.subscribe, store.getSnapshot, () => EMPTY);
    return layers.map(l => l.id);
}
