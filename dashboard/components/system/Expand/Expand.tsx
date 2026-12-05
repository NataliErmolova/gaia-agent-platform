'use client';

import { useLayoutEffect, useRef, type HTMLAttributes, type ReactNode, type Ref, type RefObject } from 'react';
import { animate, usePresence, useReducedMotion, type Transition } from 'framer-motion';
import { buildOutBlocks } from '@/components/layers/BuildOut';
import { morphFromBox, visibleBox, type MorphHandle, type ViewportBox } from '@/components/layers/boxMorph';
import { REDUCED_FADE, SLOT_OUT, SLOT_TRAVEL_PX, SPRING, slotDelay } from '@/components/layers/motion';

/*
  Expand: one surface grows out of another. A card opens into a panel (and shrinks back into it),
  a tile into its window, a button into its tray, a row into its detail: the card's box, its corners,
  its border and its shadow travel with it, and the contents slot in once it has room.

  Any element can be the origin and any element can expand: this is the motion, not a component's
  look. Built on the layers' box morph (components/layers/boxMorph.ts, the one Products' card-to-
  window and 3D Agents use), so every expand in the website moves the same way:

    - the shell starts in the origin's box with the origin's corner and grows to its own on the
      smooth spring; it's clipped while it moves (never scaled out of shape), its border and shadow
      redrawn around the clipped box so no side loses its edge
    - parts marked `data-morph-anchor="right top"` keep their size and their corner (a close button,
      a badge); a picture marked as the morph's picture travels at its own proportions
    - the origin hides while the surface stands in for it, and shows again once it has landed back
    - contents slot in, 35 ms apart (the build-out); on close they leave at once, then the shell
      shrinks into wherever the origin is NOW (a list that scrolled is still hit)
    - reduced motion: a short crossfade

  Use:
    <AnimatePresence>{open && <Expand origin={() => cardRef.current} className=…>…</Expand>}</AnimatePresence>
    or, on an element that is already yours (a motion.div with no motion of its own):
    useExpand(ref, { origin: () => cardRef.current })
  Panel takes it as `origin` (every form: dialog, sheet, anchored, the phone's bottom sheet).
*/

export interface ExpandOptions {
  /** What it grows out of and shrinks back into: read on open and again on close. */
  origin: () => HTMLElement | null;
  /** Hide the origin while the surface stands in for it. Default true. */
  hideOrigin?: boolean;
  /** Slot the contents in one by one once the shell has room. Default true. */
  buildOut?: boolean;
  /** Where the blocks to slot in live (default the surface itself). */
  contentSelector?: string;
  spring?: Transition;
}

/** Grows `ref`'s element out of `origin` when it mounts and back into it when it leaves (inside AnimatePresence). */
export function useExpand(ref: RefObject<HTMLElement | null>, { origin, hideOrigin = true, buildOut = true, contentSelector, spring = SPRING.smooth }: ExpandOptions) {
  const reduced = useReducedMotion() ?? false;
  const [isPresent, safeToRemove] = usePresence();
  const handle = useRef<MorphHandle | null>(null);
  const originNode = useRef<HTMLElement | null>(null);
  const findOrigin = useRef(origin);
  useLayoutEffect(() => {
    findOrigin.current = origin;
  });

  const blocks = (node: HTMLElement) => (buildOut ? buildOutBlocks(contentSelector ? node.querySelector(contentSelector) : node) : []);
  const showOrigin = () => {
    if (originNode.current) originNode.current.style.visibility = '';
  };

  // Open: posed in the origin's box before the first paint, growing from the next frame.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const from = findOrigin.current();
    originNode.current = from;
    if (reduced || !from || !from.isConnected) {
      node.style.opacity = '0';
      const fade = animate(node, { opacity: 1 }, REDUCED_FADE);
      return () => fade.stop();
    }
    const box: ViewportBox = visibleBox(from);
    handle.current = morphFromBox(node, box, { spring, fadeIn: true, radius: parseFloat(getComputedStyle(node).borderTopLeftRadius) || undefined });
    if (hideOrigin) from.style.visibility = 'hidden';
    const items = blocks(node);
    items.forEach(el => {
      el.style.opacity = '0';
      el.style.transform = `translateY(${SLOT_TRAVEL_PX}px)`;
    });
    const runs = items.map((el, i) => animate(el, { opacity: [0, 1], y: [SLOT_TRAVEL_PX, 0] }, { ...SPRING.smooth, delay: slotDelay(i) }));
    return () => {
      runs.forEach(r => r.stop());
      handle.current?.stop();
      showOrigin();
    };
    // Once, as the surface mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close: contents out at once, then the shell back into the origin as it stands now.
  useLayoutEffect(() => {
    if (isPresent) return;
    const node = ref.current;
    const done = () => {
      showOrigin();
      safeToRemove?.();
    };
    if (!node) return done();
    const now = findOrigin.current() ?? originNode.current;
    if (now !== originNode.current) {
      showOrigin();
      originNode.current = now;
      if (now && hideOrigin) now.style.visibility = 'hidden';
    }
    if (reduced || !now || !now.isConnected) {
      const fade = animate(node, { opacity: 0 }, REDUCED_FADE);
      void fade.then(done);
      return () => fade.stop();
    }
    blocks(node).forEach(el => void animate(el, { opacity: 0, y: SLOT_TRAVEL_PX }, SLOT_OUT));
    handle.current = morphFromBox(node, visibleBox(now), { spring: SPRING.settle, fadeIn: true, reverse: true, radius: parseFloat(getComputedStyle(node).borderTopLeftRadius) || undefined, onDone: done });
    if (!handle.current) done();
    // The presence flag alone drives the close.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPresent]);
}

export interface ExpandProps extends HTMLAttributes<HTMLDivElement>, ExpandOptions {
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/** A div that grows out of `origin` and back into it. Sit it inside AnimatePresence. */
export function Expand({ origin, hideOrigin, buildOut, contentSelector, spring, children, ref, ...rest }: ExpandProps) {
  const own = useRef<HTMLDivElement>(null);
  useExpand(own, { origin, hideOrigin, buildOut, contentSelector, spring });
  return (
    <div
      ref={node => {
        own.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) (ref as { current: HTMLDivElement | null }).current = node;
      }}
      data-ds-component="Expand"
      {...rest}
    >
      {children}
    </div>
  );
}

/** Mounts `useExpand` on an element the caller already renders (Panel's frame). */
export function ExpandDriver({ target, ...options }: ExpandOptions & { target: RefObject<HTMLElement | null> }) {
  useExpand(target, options);
  return null;
}
