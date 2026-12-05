'use client';

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { ReactNode, RefObject } from 'react';
import { isGlobalOverlayTarget } from '@/lib/utils/globalOverlay';
import { layerZ } from './z';

/*
  The layer stack: the one owner of everything that opens above something else (CONVENTIONS 5).

  Every overlay (Panel in all its forms, Confirm, Layover's layers, CardDrawer, Spotlight, Menu,
  Popover, Select, FloatingLayer, ActionMenu...) calls `useLayer({ open, ... })`. While open it is
  registered, and gets its place: `index` (0 = the bottom one), `zIndex`, `isTop`. Then:

    Escape         ONE document keydown listener (bubble phase) sends it to the top layer only.
                   Field handlers run first: anything that called `preventDefault()` on the Escape
                   (a search clearing its text, an inline edit cancelling) keeps it. Then the top
                   layer's `onEscape()` may claim it (return true); else it is dismissed. Escape
                   never reaches anything under the top layer (nor the app window's own handler).
    Outside press  ONE document pointerdown listener (capture phase) dismisses the top layer only,
                   when the press lands outside its elements. Presses inside portalled lists that
                   belong to it (`data-portal-dropdown="true"`, a registered menu above it) and on
                   global overlays (toasts, the notification stack) are never "outside".
    Focus          `initialFocus` moves focus in on open; `trapFocus` keeps Tab inside the top layer;
                   focus goes back to what had it before (the trigger) on close.
    Scroll         `lockScroll` locks the page's scroll; counted, so nested dialogs don't fight.
    Nesting        A layer opened from inside another (in the React tree, portals included) is its
                   child: it always sorts above its parent, even when both open in the same commit.

  The root of every layer carries `data-widgera-nested-modal="true"` (`layer.layerProps`): the
  website's app window (WidgeraModal) closes on presses outside it unless that mark is there.

  No provider needed: without one, a module-level stack is used. `<LayerStackProvider>` gives a
  subtree its own stack (a preview that must not interact with the page's layers).
*/

export type LayerKind = 'dialog' | 'sheet' | 'popover' | 'layover' | 'inline';
export type DismissReason = 'escape' | 'outside';

export interface LayerOptions {
  open: boolean;
  /** What it is (for debugging and `data-layer-kind`). */
  kind?: LayerKind;
  /**
   * The layer's elements. The first is its root (focus moves into it, Tab stays in it); presses inside
   * any of them are not outside (pass the trigger too, so pressing it toggles instead of re-opening).
   */
  refs?: ReadonlyArray<RefObject<Element | null>>;
  /** More "inside" than `refs` can say (an element looked up on demand). */
  contains?: (target: Node) => boolean;
  /** Close it: from Escape or an outside press. */
  onDismiss?: (reason: DismissReason) => void;
  /** Asked first on Escape while this is the top layer: return true when it used it (cleared a search). */
  onEscape?: () => boolean;
  /** Default true. False: Escape is swallowed but nothing closes (while saving). */
  dismissOnEscape?: boolean;
  /** Default true. False: a press outside does nothing (unsaved form, or a scrim that handles itself). */
  dismissOnOutside?: boolean;
  /** Keep Tab inside the root while this is the top layer. Default false. */
  trapFocus?: boolean;
  /** Lock the page's scroll while open. Default false. */
  lockScroll?: boolean;
  /** Where focus goes on open. Default 'none'. */
  initialFocus?: 'first' | 'container' | 'none' | (() => HTMLElement | null);
  /** Where focus goes on close. Default true: back to what had it before opening. */
  returnFocus?: boolean | (() => HTMLElement | null | undefined);
}

export interface LayerHandle {
  id: string;
  /** Registered right now (false while closed or playing its exit). */
  registered: boolean;
  /** Its place in the stack, 0 = bottom; -1 when not registered. */
  index: number;
  isTop: boolean;
  /** Its z: scrim at `zIndex`, frame at `zIndex + 1`. Kept while it animates out. */
  zIndex: number;
  /** Spread on the layer's root element. */
  layerProps: { 'data-widgera-nested-modal': 'true'; 'data-layer-id': string; 'data-layer-kind'?: LayerKind };
}

interface Entry {
  id: string;
  parent: string | null;
  opts: { current: LayerOptions };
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
  if (o.refs?.some(r => r.current?.contains(target))) return true;
  return !!o.contains?.(target);
}

/** Presses there are never "outside" of anything: portalled lists of the old kit, global overlays. */
function passthrough(target: Node): boolean {
  const el = target instanceof Element ? target : target.parentElement;
  if (!el) return false;
  return !!el.closest('[data-portal-dropdown="true"]') || isGlobalOverlayTarget(el);
}

/** React marks the container it listens on (`_reactListening…`); in Next.js that is `document`. */
function reactListensOn(node: object): boolean {
  return Object.keys(node).some(k => k.startsWith('_reactListening'));
}

export class LayerStackStore {
  private layers: Entry[] = [];
  private parentOf = new Map<string, string | null>();
  private snapshot: readonly Entry[] = [];
  private listeners = new Set<() => void>();
  private installed = false;
  private locked: { overflow: string; paddingRight: string } | null = null;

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
      if (p === ancestor) return true;
      p = this.parentOf.get(p) ?? null;
    }
    return false;
  }

  add(entry: Entry) {
    this.install();
    this.parentOf.set(entry.id, entry.parent);
    // A child registered first (effects run child-first) stays above its parent.
    const at = this.layers.findIndex(l => this.isAncestor(entry.id, l.id));
    if (at >= 0) this.layers.splice(at, 0, entry);
    else this.layers.push(entry);
    this.emit();
  }

  remove(id: string) {
    const i = this.layers.findIndex(l => l.id === id);
    if (i < 0) return;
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
    if (o.returnFocus === false || entry.lastReason === 'outside' || typeof document === 'undefined') return;
    const active = document.activeElement;
    const root = rootOf(entry);
    // Only when focus is still in the layer (or lost to the page): never steal it from where the person went.
    if (active && active !== document.body && !(root && root.contains(active))) return;
    const target = typeof o.returnFocus === 'function' ? o.returnFocus() : entry.returnTo;
    if (target && target.isConnected) target.focus({ preventScroll: true });
  }

  private applyScrollLock() {
    if (typeof document === 'undefined') return;
    const want = this.layers.some(l => l.opts.current.lockScroll);
    const html = document.documentElement;
    if (want && !this.locked) {
      const gutter = window.innerWidth - html.clientWidth;
      this.locked = { overflow: html.style.overflow, paddingRight: document.body.style.paddingRight };
      html.style.overflow = 'hidden';
      if (gutter > 0) document.body.style.paddingRight = `${gutter}px`;
    } else if (!want && this.locked) {
      html.style.overflow = this.locked.overflow;
      document.body.style.paddingRight = this.locked.paddingRight;
      this.locked = null;
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const top = this.top();
    if (!top) return;
    const o = top.opts.current;
    if (e.key === 'Escape') {
      // A field (or anything before us) used it; and an IME composing text owns its own Escape.
      if (e.defaultPrevented || e.isComposing) return;
      e.preventDefault();
      // Nothing under the top layer hears this Escape (the app window's own listener included).
      e.stopImmediatePropagation();
      if (o.onEscape?.()) return;
      if (o.dismissOnEscape === false || !o.onDismiss) return;
      top.lastReason = 'escape';
      o.onDismiss('escape');
      return;
    }
    if (e.key === 'Tab' && o.trapFocus && !e.defaultPrevented) {
      const root = rootOf(top);
      const active = document.activeElement;
      // Focus outside the layer (in a portal we don't know) is left alone.
      if (!root || !active || !(root === active || root.contains(active))) return;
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
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    const top = this.top();
    if (!top) return;
    const o = top.opts.current;
    if (o.dismissOnOutside === false || !o.onDismiss) return;
    const target = e.target as Node | null;
    if (!target || inside(top, target) || passthrough(target)) return;
    top.lastReason = 'outside';
    o.onDismiss('outside');
  };

  /** Attaches the two document listeners, once. */
  install() {
    if (this.installed || typeof document === 'undefined') return;
    this.installed = true;
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('pointerdown', this.onPointerDown, true);
  }

  uninstall() {
    if (!this.installed) return;
    this.installed = false;
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('pointerdown', this.onPointerDown, true);
  }
}

/*
  The document-level listener lets React field handlers claim Escape first and runs before the
  app window's fallback on `window`. React attaches its listeners at hydration; install here if
  React already listens on `document`, or on the first render of any layer.
*/
let globalStore: LayerStackStore | null = null;
function getGlobalStore(): LayerStackStore {
  globalStore ??= new LayerStackStore();
  return globalStore;
}
if (typeof document !== 'undefined' && reactListensOn(document)) getGlobalStore().install();

const StoreContext = createContext<LayerStackStore | null>(null);
const ParentContext = createContext<string | null>(null);

/** Optional: gives a subtree its own stack (a preview). Without it, the module-level stack is used. */
export function LayerStackProvider({ children }: { children: ReactNode }) {
  const store = useRef<LayerStackStore | null>(null);
  store.current ??= new LayerStackStore();
  useEffect(() => {
    const s = store.current!;
    s.install();
    return () => s.uninstall();
  }, []);
  return <StoreContext.Provider value={store.current}>{children}</StoreContext.Provider>;
}

/** Marks its children as opened from `layer` (anything they open registers as its child). */
export function LayerScope({ layer, children }: { layer: Pick<LayerHandle, 'id'>; children: ReactNode }) {
  return <ParentContext.Provider value={layer.id}>{children}</ParentContext.Provider>;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const EMPTY: readonly Entry[] = [];

/** Registers an overlay with the stack while `open`. See the top of this file. */
export function useLayer(options: LayerOptions): LayerHandle {
  const store = useContext(StoreContext) ?? getGlobalStore();
  if (typeof document !== 'undefined') store.install();
  const parent = useContext(ParentContext);
  const id = useId();
  const opts = useRef(options);
  opts.current = options;
  const { open } = options;

  useIsoLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    store.add({ id, parent, opts, returnTo: active instanceof HTMLElement ? active : null, lastReason: null });
    return () => store.remove(id);
  }, [open, store, id, parent]);

  const layers = useSyncExternalStore(store.subscribe, store.getSnapshot, () => EMPTY);
  const index = layers.findIndex(l => l.id === id);
  const lastZ = useRef(layerZ(layers.length));
  if (index >= 0) lastZ.current = layerZ(index);
  else if (open) lastZ.current = layerZ(layers.length);

  // Focus moves in once the root is in the page (a portal can mount a frame or two later).
  useEffect(() => {
    const how = opts.current.initialFocus ?? 'none';
    if (!open || how === 'none') return;
    let raf = 0;
    let tries = 0;
    const tick = () => {
      const root = opts.current.refs?.[0]?.current;
      if (!(root instanceof HTMLElement)) {
        if (tries++ < 6) raf = requestAnimationFrame(tick);
        return;
      }
      if (root.contains(document.activeElement)) return;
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
    layerProps: { 'data-widgera-nested-modal': 'true', 'data-layer-id': id, ...(options.kind ? { 'data-layer-kind': options.kind } : {}) },
  };
}

/** The stack as it stands (for devtools and tests): ids bottom to top. */
export function useLayerStackIds(): string[] {
  const store = useContext(StoreContext) ?? getGlobalStore();
  const layers = useSyncExternalStore(store.subscribe, store.getSnapshot, () => EMPTY);
  return layers.map(l => l.id);
}
