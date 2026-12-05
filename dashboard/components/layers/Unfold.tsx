'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  animate,
  cancelFrame,
  frame,
  motion,
  useMotionValue,
  usePresence,
  useReducedMotion,
  useTransform,
  type AnimationPlaybackControlsWithThen,
  type MotionValue,
} from 'framer-motion';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils/tailwindMerge';
import { PH_NO_CAPTURE } from '@/lib/analytics/privacy';
import { buildOutBlocks } from './BuildOut';
import { edgePath } from './boxMorph';
import {
  CLOSE_TIMING,
  OPEN_TIMING,
  REDUCED_FADE,
  SHADOW_IN,
  SHADOW_OUT,
  SHELL_MIN_PX,
  SHELL_RADIUS_PX,
  SLOT_OUT,
  SLOT_TRAVEL_PX,
  SPRING,
  slotDelay,
} from './motion';
import { CloseButton, TitlePill } from './SurfaceButton';

type Geometry = {
  size: { w: number; h: number };
  clip: { top: number; right: number; bottom: number; left: number };
  shift: { x: number; y: number };
  origin: { x: number; y: number; w: number; h: number };
  /** The box of what flies: the trigger's glyph (`iconOrigin`), or the trigger itself. */
  icon: { x: number; y: number; w: number; h: number };
  title: { x: number; y: number; w: number };
  /** From the title glyph's centre to the trigger's centre, in px. */
  toOrigin: { x: number; y: number };
  /** From the trigger's centre to the title glyph's centre, in px. */
  toTitle: { x: number; y: number };
  /** The scale at which the trigger's look is the size of the title glyph. */
  titleScale: number;
};

const px = (value: number) => Math.max(0, value);

/** The opt-in header blur: the island footer's own (DS-SPEC section 5), strongest at the top edge. */
const HEADER_BLUR = 'blur(6px)';
const HEADER_MASK = 'linear-gradient(to top, transparent, black 60%)';

/**
 * A panel that unfolds out of the control that summoned it (DS-SPEC section 3).
 *
 * Open: the trigger's icon leaves first and flies to the panel's corner, where it becomes the title
 * pill's icon (the one lively spring); the tray follows it out of the trigger's box by its clip
 * (its 32px corner never changes, so it never turns from a pill into a rectangle); the header slots
 * in; then every block of the content slots in, 35 ms apart (found by itself, see `BuildOut`).
 * Close is the reverse, landing on where the trigger is NOW (it is looked up again, so a list that scrolled or a
 * trigger that was redrawn is still hit): the contents and header leave at once, the tray shrinks
 * back into the trigger, critically damped, and the icon goes home.
 *
 * While it moves, nothing is drawn that the clip would cut: the tray's shadow is its own layer,
 * shown only at rest (it fades in as the tray lands and out before it shrinks), and its 1px edge is a
 * ring that follows the clip, so no side ever loses its border. At rest the clip is removed.
 *
 * It must sit inside `AnimatePresence`: removing it plays the close and only then lets it go. It
 * fills the box its parent gives it; the parent owns where that box is, the focus boundary and the
 * inert background. Reduced motion is an instant crossfade.
 */
export function Unfold({
  origin,
  iconOrigin,
  icon,
  title,
  titlePrivate = false,
  closeLabel,
  onClose,
  closeDisabled = false,
  modal = false,
  bounds,
  material = 'tray',
  label,
  footer,
  island,
  headerBlur = false,
  className,
  contentClassName,
  children,
}: {
  /** The trigger's icon (or the trigger), read when the panel opens and again when it closes. */
  origin: () => HTMLElement | null;
  /**
   * Opt-in, for a trigger that is more than an icon (a pill with a label, an "Add products"
   * button): its glyph. Then only the glyph flies to the title's icon slot and lands as the same
   * glyph, while the shell still grows from the trigger's whole box. Left out, the whole trigger
   * flies, as it always has.
   */
  iconOrigin?: RefObject<HTMLElement | null>;
  icon: IconDefinition;
  title: ReactNode;
  /** Keeps the title out of session recordings (free text that can quote private content). */
  titlePrivate?: boolean;
  /** A round close in the header; leave out for a panel that is closed from elsewhere. */
  closeLabel?: string;
  onClose?: () => void;
  closeDisabled?: boolean;
  modal?: boolean;
  /**
   * The box the shell may never leave while it moves (the window it opens in), in viewport px, read
   * with the trigger. Left out, the screen. A trigger near the window's edge would otherwise start
   * and end the shell past that edge.
   */
  bounds?: () => { left: number; top: number; right: number; bottom: number } | null;
  /** `column`: a section panel, on the Column tray material (see `Tray`). */
  material?: 'tray' | 'column';
  /** The dialog's accessible name (defaults to the title when it is a string). */
  label?: string;
  footer?: ReactNode;
  /**
   * The panel's floating actions (an `ActionIsland`): laid over the bottom of the panel, inside its
   * clip, with the content scrolling under it. It runs its own entrance, never the build-out's.
   */
  island?: ReactNode;
  /**
   * Opt-in: the header carries the island footer's progressive blur, mirrored (strongest at the
   * panel's top edge), so content scrolled under the title pill is frosted rather than read through
   * it. For a panel whose content runs edge to edge under its header (a gallery of pictures).
   */
  headerBlur?: boolean;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion() ?? false;
  const [isPresent, safeToRemove] = usePresence();
  const box = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement>(null);
  const titleIcon = useRef<HTMLSpanElement>(null);
  const glyph = useRef<HTMLSpanElement>(null);
  const cloneHost = useRef<HTMLDivElement>(null);
  const originNode = useRef<HTMLElement | null>(null);
  const findOrigin = useRef(origin);
  const findBounds = useRef(bounds);
  const findIcon = useRef(iconOrigin);
  useLayoutEffect(() => {
    findOrigin.current = origin;
    findBounds.current = bounds;
    findIcon.current = iconOrigin;
  });
  /** What flies, hides while the panel is open and comes back: the glyph, or the whole trigger. */
  const flyerOf = (trigger: HTMLElement | null): HTMLElement | null => {
    const icon = findIcon.current?.current;
    return icon && icon.isConnected ? icon : trigger;
  };
  const runs = useRef<AnimationPlaybackControlsWithThen[]>([]);
  const generation = useRef(0);
  const size = useRef({ w: 0, h: 0 });

  // The shell: its clip (px in from each edge, one constant radius), on only while it moves, and
  // the shift that keeps the trigger's box inside it while it starts outside the panel (a popover
  // below its trigger).
  const top = useMotionValue(0);
  const right = useMotionValue(0);
  const bottom = useMotionValue(0);
  const left = useMotionValue(0);
  const clipOn = useMotionValue(0);
  const shiftX = useMotionValue(0);
  const shiftY = useMotionValue(0);
  // Hidden until the open says otherwise: the first paint never shows the panel whole (a value set
  // in the layout effect reaches the DOM only on framer's next frame).
  const shellOpacity = useMotionValue(0);
  const shadowOpacity = useMotionValue(0);
  const insets = [top, right, bottom, left, clipOn] as MotionValue<number>[];
  const clipPath = useTransform(insets, ([t, r, b, l, on]: number[]) =>
    on ? `inset(${px(t)}px ${px(r)}px ${px(b)}px ${px(l)}px round ${SHELL_RADIUS_PX}px)` : 'none'
  );
  const edgeClip = useTransform(insets, ([t, r, b, l, on]: number[]) => {
    const { w, h } = size.current;
    return on && w && h ? edgePath(px(l), px(t), w - px(l) - px(r), h - px(t) - px(b)) : 'none';
  });
  const edgeVisibility = useTransform(clipOn, on => (on ? 'visible' : 'hidden'));
  // The travelling icon: the trigger's own look (a clone) handing over to the title's glyph.
  const glyphX = useMotionValue(0);
  const glyphY = useMotionValue(0);
  const glyphOpacity = useMotionValue(0);
  const cloneX = useMotionValue(0);
  const cloneY = useMotionValue(0);
  const cloneScale = useMotionValue(1);
  const cloneOpacity = useMotionValue(0);

  // The open waits for the next frame; a close (or an unmount) before then cancels it.
  const startFrame = useRef(0);
  // A reversal waiting for the next animation frame (see the close and the reopen below).
  const turn = useRef<(() => void) | null>(null);
  const stop = () => {
    cancelAnimationFrame(startFrame.current);
    if (turn.current) cancelFrame(turn.current);
    turn.current = null;
    runs.current.forEach(run => run.stop());
    runs.current = [];
  };
  const run = (controls: AnimationPlaybackControlsWithThen) => {
    runs.current.push(controls);
    return controls;
  };

  /** The clip on (and the shell's own edge handed to the ring) while moving; off at rest. */
  const setMoving = (moving: boolean) => {
    clipOn.jump(moving ? 1 : 0);
    const node = shell.current;
    if (!node) return;
    node.style.borderColor = moving ? 'transparent' : '';
    node.style.willChange = moving ? 'transform, opacity, clip-path' : '';
  };

  /** Where everything starts (and ends on close), measured now in the panel's own px. */
  const measure = useCallback((): Geometry | null => {
    const host = box.current;
    const from = originNode.current;
    const target = titleIcon.current;
    if (!host || !from || !target || !from.isConnected) return null;
    const hostRect = host.getBoundingClientRect();
    // An ancestor's scale (the window's own open) shrinks every rect alike: undo it.
    const k = hostRect.width / (host.offsetWidth || 1) || 1;
    const W = host.offsetWidth;
    const H = host.offsetHeight;
    const o = from.getBoundingClientRect();
    if (!o.width || !o.height || !W || !H) return null;
    const ox = (o.left - hostRect.left) / k;
    const oy = (o.top - hostRect.top) / k;
    const ow = o.width / k;
    const oh = o.height / k;
    // What flies: the glyph when one is named, else the trigger (then the same box as above).
    const flyer = flyerOf(from);
    const f = flyer && flyer !== from ? flyer.getBoundingClientRect() : o;
    const ix = (f.left - hostRect.left) / k;
    const iy = (f.top - hostRect.top) / k;
    const iw = f.width / k || ow;
    const ih = f.height / k || oh;
    // The start box: the trigger's, at least three radii on each side so the corner is never
    // clamped into a pill, and no bigger than the panel.
    const cw = Math.min(Math.max(ow, SHELL_MIN_PX), W);
    const ch = Math.min(Math.max(oh, SHELL_MIN_PX), H);
    let cx = ox + ow / 2 - cw / 2;
    let cy = oy + oh / 2 - ch / 2;
    // Never off the screen, nor out of the window it opens in: a trigger near an edge would otherwise
    // start and end the shell past it.
    const limit = findBounds.current?.();
    const minX = Math.max(0, limit?.left ?? 0);
    const minY = Math.max(0, limit?.top ?? 0);
    const maxX = Math.min(window.innerWidth, limit?.right ?? Infinity);
    const maxY = Math.min(window.innerHeight, limit?.bottom ?? Infinity);
    const vx = (minX - hostRect.left) / k;
    const vy = (minY - hostRect.top) / k;
    cx = Math.max(vx, Math.min(cx, vx + (maxX - minX) / k - cw));
    cy = Math.max(vy, Math.min(cy, vy + (maxY - minY) / k - ch));
    const dx = cx < 0 ? cx : cx + cw > W ? cx + cw - W : 0;
    const dy = cy < 0 ? cy : cy + ch > H ? cy + ch - H : 0;
    cx -= dx;
    cy -= dy;
    const t = target.getBoundingClientRect();
    // The shell's shift moves the title with it: measure it as it stands at rest.
    const tx = (t.left - hostRect.left) / k - shiftX.get();
    const ty = (t.top - hostRect.top) / k - shiftY.get();
    const tw = t.width / k;
    const toOrigin = { x: ix + iw / 2 - (tx + tw / 2), y: iy + ih / 2 - (ty + tw / 2) };
    return {
      size: { w: W, h: H },
      clip: { top: cy, left: cx, right: W - cx - cw, bottom: H - cy - ch },
      shift: { x: dx, y: dy },
      origin: { x: ox, y: oy, w: ow, h: oh },
      icon: { x: ix, y: iy, w: iw, h: ih },
      title: { x: tx, y: ty, w: tw },
      toOrigin,
      toTitle: { x: -toOrigin.x, y: -toOrigin.y },
      titleScale: tw / Math.max(iw, ih),
    };
  }, [shiftX, shiftY]);

  // The blocks that slot in: the content's own (BuildOut), then the footer.
  const slots = () => {
    const root = shell.current;
    if (!root) return [];
    const items = buildOutBlocks(root.querySelector('[data-layer="panel-content"]'));
    const foot = root.querySelector<HTMLElement>('[data-layer="panel-footer"]');
    if (foot) items.push(foot);
    for (const node of items) node.dataset.unfoldSlotted = '';
    return items;
  };

  /** The look of what flies (the trigger, or its glyph), copied onto the travelling icon in place. */
  const dressClone = (from: HTMLElement, geometry: Geometry) => {
    const host = cloneHost.current;
    if (!host) return;
    const flyer = flyerOf(from) ?? from;
    const copy = flyer.cloneNode(true) as HTMLElement;
    copy.inert = true;
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    copy.style.opacity = '';
    copy.style.margin = '0';
    if (flyer !== from) {
      // A glyph takes its colour and size from the trigger around it: carry them with the copy.
      const look = getComputedStyle(flyer);
      copy.style.color = look.color;
      copy.style.fontSize = look.fontSize;
      copy.style.width = '100%';
      copy.style.height = '100%';
    }
    host.replaceChildren(copy);
    host.style.left = `${geometry.icon.x}px`;
    host.style.top = `${geometry.icon.y}px`;
    host.style.width = `${geometry.icon.w}px`;
    host.style.height = `${geometry.icon.h}px`;
    if (glyph.current) {
      glyph.current.style.left = `${geometry.title.x}px`;
      glyph.current.style.top = `${geometry.title.y}px`;
    }
  };

  // Open, before the first paint, so the panel is never seen whole before it grows.
  useLayoutEffect(() => {
    originNode.current = findOrigin.current();
    shell.current?.focus({ preventScroll: true });
    const items = slots();
    const geometry = reduced ? null : measure();
    if (!geometry) {
      // Reduced motion (or a trigger that is gone): the panel crossfades in, whole.
      shellOpacity.jump(0);
      shadowOpacity.jump(0);
      run(animate(shellOpacity, 1, REDUCED_FADE));
      run(animate(shadowOpacity, 1, REDUCED_FADE));
      return () => stop();
    }
    const from = originNode.current!;
    size.current = geometry.size;
    // The trigger's icon leaves its place: a clone of it flies, the original waits hidden.
    dressClone(from, geometry);
    (flyerOf(from) ?? from).style.opacity = '0';
    if (titleIcon.current) titleIcon.current.style.opacity = '0';
    top.jump(geometry.clip.top);
    right.jump(geometry.clip.right);
    bottom.jump(geometry.clip.bottom);
    left.jump(geometry.clip.left);
    shiftX.jump(geometry.shift.x);
    shiftY.jump(geometry.shift.y);
    shellOpacity.jump(0);
    shadowOpacity.jump(0);
    glyphX.jump(geometry.toOrigin.x);
    glyphY.jump(geometry.toOrigin.y);
    glyphOpacity.jump(0);
    cloneX.jump(0);
    cloneY.jump(0);
    cloneScale.jump(1);
    cloneOpacity.jump(1);
    setMoving(true);
    const headerNode = header.current;
    if (headerNode) {
      headerNode.style.opacity = '0';
      headerNode.style.transform = `translateY(${-SLOT_TRAVEL_PX}px)`;
    }
    items.forEach(node => {
      node.style.opacity = '0';
      node.style.transform = `translateY(${SLOT_TRAVEL_PX}px)`;
    });
    // Posed now, before the first paint; moving from the next frame, so the panel's own mount work
    // (its effects) does not eat the springs' first frames.
    startFrame.current = requestAnimationFrame(() => openFrom(geometry, items));
    return () => stop();
    // Once, as the panel mounts; a reopen mid-close is handled by the presence effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The open's moves, from wherever everything stands now. */
  function openFrom(geometry: Geometry, items: HTMLElement[], fresh = true) {
    const mine = ++generation.current;
    setMoving(true);
    // The icon leads: the lively spring, straight to the corner.
    run(animate(cloneX, geometry.toTitle.x, SPRING.bouncy));
    run(animate(cloneY, geometry.toTitle.y, SPRING.bouncy));
    run(animate(cloneScale, geometry.titleScale, SPRING.bouncy));
    run(animate(cloneOpacity, 0, OPEN_TIMING.handover));
    run(animate(glyphOpacity, 1, OPEN_TIMING.handover));
    run(animate(glyphX, 0, SPRING.bouncy));
    const flight = run(animate(glyphY, 0, SPRING.bouncy));
    // The tray follows it out of the trigger.
    // Opened again mid-close (`fresh` false), the shell turns around at once with its speed.
    const shellDelay = fresh ? OPEN_TIMING.shell : 0;
    const shellMove = { ...SPRING.smooth, delay: shellDelay };
    run(animate(shellOpacity, 1, { duration: OPEN_TIMING.shellFade, delay: shellDelay }));
    const grown = Promise.all(
      [top, right, bottom, left, shiftX, shiftY].map(value => run(animate(value, 0, shellMove)))
    );
    void grown.then(() => {
      if (generation.current !== mine) return;
      // Landed: the clip comes off, the edge is the shell's own again, and the shadow fades up.
      setMoving(false);
      run(animate(shadowOpacity, 1, SHADOW_IN));
    });
    const headerIn = header.current
      ? run(
          animate(
            header.current,
            fresh ? { opacity: [0, 1], y: [-SLOT_TRAVEL_PX, 0] } : { opacity: 1, y: 0 },
            { ...SPRING.snappy, delay: OPEN_TIMING.header }
          )
        )
      : Promise.resolve();
    // The title's icon takes over only when both the flight and the header are at rest, so the
    // two are in exactly the same place.
    void Promise.all([flight, headerIn]).then(() => {
      if (generation.current !== mine) return;
      if (titleIcon.current) titleIcon.current.style.opacity = '';
      glyphOpacity.jump(0);
    });
    items.forEach((node, index) =>
      run(
        animate(node, fresh ? { opacity: [0, 1], y: [SLOT_TRAVEL_PX, 0] } : { opacity: 1, y: 0 }, {
          ...SPRING.smooth,
          delay: slotDelay(index),
        })
      )
    );
  }

  // Close: the reverse onto where the trigger is now, then let the presence go. A reopen
  // mid-close turns it around.
  useEffect(() => {
    if (isPresent) return;
    const mine = ++generation.current;
    // Still clipped: the open is under way, so this close is a reversal. It turns around at once,
    // from where the shell is and with the speed it has (framer carries a value's live velocity
    // into the next spring); the ordered start (contents first, then the shell) is for a close from
    // rest. A wait here would freeze the shell and then throw it on with a stale speed.
    const turning = clipOn.get() === 1;
    const close = () => {
      if (generation.current !== mine) return;
      stop();
      const items = slots();
      // The trigger may have been redrawn or moved since the open: look it up again.
      const previous = originNode.current;
      const current = findOrigin.current() ?? previous;
      if (current && current !== previous) {
        if (previous) (flyerOf(previous) ?? previous).style.opacity = '';
        originNode.current = current;
      }
      const from = originNode.current;
      const done = () => {
        if (generation.current !== mine) return;
        if (from) (flyerOf(from) ?? from).style.opacity = '';
        safeToRemove?.();
      };
      if (reduced) {
        run(animate(shadowOpacity, 0, REDUCED_FADE));
        run(animate(shellOpacity, 0, REDUCED_FADE)).then(done);
        return;
      }
      const geometry = measure();
      const out = { ...SLOT_OUT };
      items.forEach(node => run(animate(node, { opacity: 0, y: SLOT_TRAVEL_PX }, out)));
      run(animate(shadowOpacity, 0, SHADOW_OUT));
      if (!geometry || !from) {
        // Nowhere to go back to: the panel fades where it is.
        if (header.current) run(animate(header.current, { opacity: 0 }, out));
        run(animate(shellOpacity, 0, { ...REDUCED_FADE, delay: CLOSE_TIMING.shell })).then(done);
        return;
      }
      size.current = geometry.size;
      (flyerOf(from) ?? from).style.opacity = '0';
      // Opened all the way, the title's icon becomes the travelling one again before the header
      // leaves; caught mid-open, the icon that is already flying simply turns around.
      const landed = titleIcon.current?.style.opacity !== '0';
      if (landed) {
        dressClone(from, geometry);
        glyphX.jump(0);
        glyphY.jump(0);
        glyphOpacity.jump(1);
        cloneX.jump(geometry.toTitle.x);
        cloneY.jump(geometry.toTitle.y);
        cloneScale.jump(geometry.titleScale);
        cloneOpacity.jump(0);
        if (titleIcon.current) titleIcon.current.style.opacity = '0';
      }
      if (header.current) run(animate(header.current, { opacity: 0, y: -SLOT_TRAVEL_PX }, out));
      setMoving(true);
      const shellDelay = turning ? 0 : CLOSE_TIMING.shell;
      const back = { ...SPRING.settle, delay: shellDelay };
      // Distances in px are done within half a pixel: no invisible tail keeps the panel mounted.
      const backPx = { ...back, restDelta: 0.5, restSpeed: 20 };
      const handover = {
        duration: CLOSE_TIMING.handover.duration,
        delay: shellDelay + CLOSE_TIMING.handover.delay,
      };
      void Promise.all([
        run(animate(top, geometry.clip.top, backPx)),
        run(animate(right, geometry.clip.right, backPx)),
        run(animate(bottom, geometry.clip.bottom, backPx)),
        run(animate(left, geometry.clip.left, backPx)),
        run(animate(shiftX, geometry.shift.x, backPx)),
        run(animate(shiftY, geometry.shift.y, backPx)),
        run(
          animate(shellOpacity, 0, {
            ...CLOSE_TIMING.shellFade,
            delay: CLOSE_TIMING.shellFade.delay - CLOSE_TIMING.shell + shellDelay,
          })
        ),
        run(animate(glyphX, geometry.toOrigin.x, backPx)),
        run(animate(glyphY, geometry.toOrigin.y, backPx)),
        run(animate(glyphOpacity, 0, handover)),
        run(animate(cloneX, 0, backPx)),
        run(animate(cloneY, 0, backPx)),
        run(animate(cloneScale, 1, back)),
        run(animate(cloneOpacity, 1, handover)),
      ]).then(done);
    };
    // A reversal starts on the animation clock, in the next frame: the open runs on to that frame
    // and turns there, from exactly what is drawn and with its speed, the clip and the icon on one
    // clock. Stopped between frames, a spring is sampled ahead of what was drawn and jumps.
    if (turning && !reduced) {
      turn.current = close;
      frame.update(close);
    } else close();
    // The presence flag alone drives the close.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPresent]);

  // Brought back while it was closing: open again from wherever it stands.
  const wasPresent = useRef(isPresent);
  useEffect(() => {
    const returning = !wasPresent.current && isPresent;
    wasPresent.current = isPresent;
    if (!returning) return;
    const mine = generation.current;
    const reopen = () => {
      if (generation.current !== mine) return;
      stop();
      const geometry = measure();
      if (!geometry || reduced) {
        ++generation.current;
        setMoving(false);
        run(animate(shellOpacity, 1, REDUCED_FADE));
        run(animate(shadowOpacity, 1, REDUCED_FADE));
        run(animate(cloneOpacity, 0, REDUCED_FADE));
        run(animate(glyphOpacity, 0, REDUCED_FADE));
        if (titleIcon.current) titleIcon.current.style.opacity = '';
        slots().forEach(node => run(animate(node, { opacity: 1, y: 0 }, REDUCED_FADE)));
        if (header.current) run(animate(header.current, { opacity: 1, y: 0 }, REDUCED_FADE));
        return;
      }
      const trigger = flyerOf(originNode.current);
      if (trigger) trigger.style.opacity = '0';
      openFrom(geometry, slots(), false);
    };
    // Turned around mid-close: on the animation clock, like the close's own reversal.
    turn.current = reopen;
    frame.update(reopen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPresent]);

  // Leaving the page mid-flight: the trigger is never left hidden.
  useEffect(
    () => () => {
      const trigger = flyerOf(originNode.current);
      if (trigger) trigger.style.opacity = '';
    },
    []
  );

  return (
    <div ref={box} data-unfold className={cn('relative h-full min-h-0 w-full', className)}>
      {/* The tray's shadow, its own layer: the clip never cuts it, and it is only shown at rest. */}
      <motion.div
        aria-hidden="true"
        data-layer="panel-shadow"
        className={cn(
          'pointer-events-none absolute inset-0 rounded-max',
          material === 'column' ? 'ds-column-shadow' : 'shadow-blur-container'
        )}
        style={{ opacity: shadowOpacity }}
      />
      <motion.div
        ref={shell}
        role="dialog"
        aria-modal={modal}
        aria-label={label ?? (typeof title === 'string' ? title : undefined)}
        tabIndex={-1}
        data-layer="panel"
        className={cn(
          'ds-tray h-full min-h-0 w-full shadow-none outline-none',
          material === 'column' && 'ds-tray-column'
        )}
        style={{ clipPath, x: shiftX, y: shiftY, opacity: shellOpacity }}
      >
        <div ref={header} data-layer="panel-header" className="ds-panel-header">
          {headerBlur && (
            <span
              aria-hidden="true"
              data-header-blur
              className="pointer-events-none absolute inset-x-0 -bottom-4 top-0 -z-10"
              style={{
                backdropFilter: HEADER_BLUR,
                WebkitBackdropFilter: HEADER_BLUR,
                maskImage: HEADER_MASK,
                WebkitMaskImage: HEADER_MASK,
              }}
            />
          )}
          <div className="flex min-w-0">
            <TitlePill
              icon={icon}
              iconRef={titleIcon}
              className={cn('min-w-0', titlePrivate && PH_NO_CAPTURE)}
            >
              {title}
            </TitlePill>
          </div>
          {closeLabel && onClose && (
            <CloseButton
              aria-label={closeLabel}
              disabled={closeDisabled}
              onClick={() => {
                if (!closeDisabled) onClose();
              }}
            />
          )}
        </div>
        <div
          data-layer="panel-content"
          className={cn('ds-panel-content', footer && 'pb-4', contentClassName)}
        >
          {children}
        </div>
        {footer && (
          <div data-layer="panel-footer" className="ds-panel-footer">
            {footer}
          </div>
        )}
        {island}
      </motion.div>
      {/* The tray's edge while the clip is on: a ring on the clip's own box, so every side keeps
          its 1px border as it grows. Hidden at rest, where the shell draws its own. */}
      <motion.div
        aria-hidden="true"
        data-layer="panel-edge"
        className="pointer-events-none absolute inset-0"
        style={{
          clipPath: edgeClip,
          visibility: edgeVisibility,
          x: shiftX,
          y: shiftY,
          opacity: shellOpacity,
          background: 'var(--layer-edge-stroke)',
        }}
      />
      {/* The travelling icon, outside the shell so its clip never cuts it. */}
      <motion.div
        ref={cloneHost}
        aria-hidden="true"
        className="pointer-events-none absolute flex items-center justify-center"
        style={{ x: cloneX, y: cloneY, scale: cloneScale, opacity: cloneOpacity }}
      />
      <motion.span
        ref={glyph}
        aria-hidden="true"
        className="ds-icon-20 ds-glyph-gray pointer-events-none absolute"
        style={{ x: glyphX, y: glyphY, opacity: glyphOpacity }}
      >
        <FontAwesomeIcon icon={icon} />
      </motion.span>
    </div>
  );
}
