'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { HTMLMotionProps, TargetAndTransition, Transition } from 'framer-motion';
import { Children, isValidElement, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import type { ReactNode, Ref } from 'react';
import { SPRING as LAYERS_SPRING } from '@/components/layers/motion';

/*
  The system's motion, in one place. Every component that opens, closes, grows, shrinks or swaps
  uses one of these presets, so the whole website moves the same way and nothing ever snaps.

  Built on the layer system's four springs (components/layers/motion.ts) so the system and the
  layers panels share one physics. Movement is minimal on purpose: a few px and a few % of scale,
  with opacity carrying most of it. Exits are quicker than entrances (the eye follows what arrives,
  not what leaves). With reduced motion every preset becomes a short crossfade.

  Growing one surface out of another (a card into its panel, with its border and corners) is
  `Expand` (components/system/Expand), on the same springs.

  Three ways to use it, from least to most code:

    <Presence show={open} preset="pop" side="bottom">…</Presence>     one element that comes and goes
    <Collapse open={open}>…</Collapse>                                 a block that grows / shrinks in height
    <motion.div {...useMotionPreset('pop', { side })} />               when the element is already a motion.div
                                                                       (wrap it in <AnimatePresence> yourself)
*/

/**
 * The springs: the layer system's four (smooth, snappy, settle…) plus `indicator`, the segmented
 * control's mark (a small mark over a short distance, landing in ~160 ms, ahead of the pane it
 * selects; components/settings/motion INDICATOR_SPRING).
 */
export const SPRING = {
  ...LAYERS_SPRING,
  indicator: { type: 'spring', stiffness: 520, damping: 38 },
} as const;

/**
 * The Control Tower's mandate build (components/demo/MandateBuild): each phrase of the person's message
 * lights up, a line travels to the mandate row it becomes, the row lands. `step` is the time per phrase,
 * `draw` the line's travel, `lead` the pause before the first phrase, `stamp` the pause before "Signed".
 * The demo asks the agent to wait for this (start_delay_ms), so keep MANDATE_BUILD_TOTAL_MS in step.
 */
export const MANDATE_BUILD = { lead: 0.8, step: 1.3, draw: 0.7, stamp: 0.6 } as const;
export const MANDATE_BUILD_TOTAL_MS = Math.round((MANDATE_BUILD.lead + 6 * MANDATE_BUILD.step + MANDATE_BUILD.stamp) * 1000);
/** A catch card flashing when the step it belongs to is stopped (Control Tower column). */
export const ATTENTION_PULSE = { duration: 1.4, ease: 'easeOut' } as const;
/** A step that is waiting on someone right now (StepTrail's active mark): a slow ring, only while it waits. */
export const WAITING_PULSE = { duration: 1.2, repeat: Infinity, ease: 'easeOut' } as const;
/**
 * The presentation's pointer (components/demo/DemoPointer): `travel` to the button, `press` down and up,
 * `linger` before it fades. `beat` is the pause before an automatic tap, so people see what is about to happen.
 */
export const DEMO_POINTER = { travel: 0.9, press: 0.16, linger: 0.7, beat: 1.6 } as const;
/** Presentation pacing: how long a caption about a catch stays, and the pause after a chapter ends. */
export const PRESENTATION = { caption: 5, outro: 4 } as const;
/** A chapter of the presentation leaving and the next arriving (Live). */
export const CHAPTER_SWAP = { out: 0.28, in: 0.4 } as const;
/** The side navigation folding to its icon rail and back (SideNav). */
export const SIDE_NAV = { expanded: 232, rail: 72 } as const;

/** Short tweens for opacity and for every exit. */
export const DURATION = { in: 0.18, out: 0.12, fade: 0.14 } as const;
export const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
/** The ease every exit that accelerates away uses (a layer sliding off, a drawer folding up). */
export const EASE_IN: [number, number, number, number] = [0.4, 0, 1, 1];

/*
  Overlay timing, named (CONVENTIONS 6: no literal durations in components). Values are exactly the
  ones the shells used before they were named, so nothing moves differently.
*/
/**
 * Drag and drop (DragDrop): the others sliding to make room, the carried card settling into its new
 * place (or sinking into a folder), and the lift / shrink while carried. Same values as the space home grid.
 */
export const DRAG = {
  reflow: { ms: 300, ease: 'cubic-bezier(0.45, 0, 0.2, 1)' },
  settle: { ms: 320, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  lift: { ms: 200, scale: 1.03, into: 0.86 },
  fade: { ms: 160, reduced: 120 },
} as const;

export const MOTION = {
  /** A dialog's dim fading in and out (Panel, Modal, Dialog, Sheet). */
  scrim: { duration: 0.2 },
  /** The dim (or the click-catcher) over a window's content while a layer lies on it (Layover, CardStack). */
  scrimSlow: { duration: 0.3 },
  /** A window's content stepping back under a Layover layer. */
  recede: { duration: 0.32, ease: EASE_OUT },
  /** CardStack's page receding under its panel. */
  recedeStack: { duration: 0.4, ease: EASE_OUT },
  /** A Layover layer sliding up into place, per depth. */
  layerIn: { page: { duration: 0.34, ease: EASE_OUT }, stack: { duration: 0.45, ease: EASE_OUT } },
  /** A Layover layer sliding away. */
  layerOut: { duration: 0.26, ease: EASE_IN },
  /** The legacy shells' frames (Overlay.tsx Modal / Dialog / Sheet). */
  modal: { duration: 0.26, ease: EASE_OUT },
  confirm: { duration: 0.24, ease: EASE_OUT },
  sheet: { duration: 0.3, ease: EASE_OUT },
  /** CardDrawer: the list fading under it, the content folding behind its card. */
  drawer: { fade: { duration: 0.18 }, fadeOutDelay: 0.12, sinkDelay: 0.08, contentDelay: 0.06, contentOut: { duration: 0.2, ease: EASE_IN } },
  /** A persistent region revealing from its trigger (AnchoredReveal). */
  anchoredReveal: {
    enter: { type: 'spring', stiffness: 260, damping: 28 },
    leave: { duration: 0.15, ease: [0.4, 0, 0.2, 1] },
    fade: { duration: 0.2, ease: [0.4, 0, 0.2, 1] },
  },
  /** Spotlight (Web Animations API: ms and CSS easings). */
  spotlight: {
    ease: 'cubic-bezier(0.22, 1, 0.36, 1)',
    easeIn: 'cubic-bezier(0.4, 0, 1, 1)',
    fade: 220,
    reduced: 120,
    glide: 380,
    glideBack: 360,
    cardFade: 160,
    cardFadeOut: 200,
    item: 260,
    itemDelay: 200,
    itemStep: 60,
    itemOut: 180,
    itemOutStep: 45,
    backAfter: 120,
    backdropOut: 300,
    backdropOutDelay: 60,
  },
} as const;

/** The one dim behind a dialog (Panel, Confirm). The legacy shells keep their own lighter dims. */
export const DIM = {
  dialog: 'bg-black/40',
  /** Modal, Sheet, Layover `dim`, CardStack `dim` (the App Store's 25%). */
  soft: 'bg-black/25',
  /** The legacy Dialog. */
  confirm: 'bg-black/35',
} as const;

export type MotionPreset =
  /** Floating panels from a trigger: menus, popovers, select lists. Scales from the trigger's edge. */
  | 'pop'
  /** Tooltips and hints: a smaller pop, quicker. */
  | 'hint'
  /** Fades only: scrims, swapped content, things that shouldn't move. */
  | 'fade'
  /** Rises a few px into place: toasts, banners, inline messages, footer islands. */
  | 'rise'
  /** Grows from nothing in place: check marks, badges, the clear button, a dot. */
  | 'grow'
  /** A centred dialog: rises a little and settles. */
  | 'dialog'
  /** A sheet that slides in from an edge (`side`: bottom for the phone's bottom sheet, right for a side sheet). */
  | 'sheet';

export type MotionSide = 'top' | 'bottom' | 'left' | 'right';

/** Where a `pop` scales from: the edge that faces its trigger. */
const ORIGIN: Record<MotionSide, string> = { bottom: 'top center', top: 'bottom center', left: 'center right', right: 'center left' };
const NUDGE: Record<MotionSide, { x?: number; y?: number }> = { bottom: { y: -4 }, top: { y: 4 }, left: { x: 4 }, right: { x: -4 } };

interface PresetMotion {
  initial: TargetAndTransition;
  animate: TargetAndTransition;
  exit: TargetAndTransition;
  style?: { transformOrigin?: string };
}

const out = (t: TargetAndTransition): TargetAndTransition => ({ ...t, transition: { duration: DURATION.out, ease: 'easeIn' } });
const fadeIn: Transition = { duration: DURATION.fade, ease: 'easeOut' };

/** The motion props of one preset (pure: no hooks, so it can be used anywhere). */
export function motionPreset(preset: MotionPreset, { side = 'bottom', reduced = false }: { side?: MotionSide; reduced?: boolean } = {}): PresetMotion {
  if (reduced || preset === 'fade') {
    return { initial: { opacity: 0 }, animate: { opacity: 1, transition: fadeIn }, exit: out({ opacity: 0 }) };
  }
  switch (preset) {
    case 'pop':
      return {
        initial: { opacity: 0, scale: 0.96, ...NUDGE[side] },
        animate: { opacity: 1, scale: 1, x: 0, y: 0, transition: { ...SPRING.snappy, opacity: fadeIn } },
        exit: out({ opacity: 0, scale: 0.97, ...NUDGE[side] }),
        style: { transformOrigin: ORIGIN[side] },
      };
    case 'hint':
      return {
        initial: { opacity: 0, scale: 0.98, ...NUDGE[side] },
        animate: { opacity: 1, scale: 1, x: 0, y: 0, transition: { duration: 0.12, ease: 'easeOut' } },
        exit: { opacity: 0, transition: { duration: 0.08 } },
        style: { transformOrigin: ORIGIN[side] },
      };
    case 'rise':
      return {
        initial: { opacity: 0, y: 8, scale: 0.98 },
        animate: { opacity: 1, y: 0, scale: 1, transition: { ...SPRING.smooth, opacity: fadeIn } },
        exit: out({ opacity: 0, y: 4, scale: 0.98 }),
      };
    case 'grow':
      return {
        initial: { opacity: 0, scale: 0.6 },
        animate: { opacity: 1, scale: 1, transition: { ...SPRING.snappy, opacity: fadeIn } },
        exit: out({ opacity: 0, scale: 0.6 }),
      };
    case 'dialog':
      return {
        initial: { opacity: 0, y: 24, scale: 0.98 },
        animate: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.28, ease: EASE_OUT } },
        exit: { opacity: 0, y: 16, scale: 0.98, transition: { duration: 0.2, ease: 'easeIn' } },
      };
    case 'sheet': {
      const off = side === 'bottom' ? { y: '105%' } : side === 'top' ? { y: '-105%' } : side === 'right' ? { x: '105%' } : { x: '-105%' };
      return {
        initial: off,
        animate: { x: 0, y: 0, transition: { duration: 0.28, ease: EASE_OUT } },
        exit: { ...off, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } },
      };
    }
  }
}

/** `motionPreset` with the viewer's reduced-motion setting applied. Spread onto a motion element. */
export function useMotionPreset(preset: MotionPreset, opts: { side?: MotionSide } = {}): PresetMotion {
  const reduced = useReducedMotion() ?? false;
  return motionPreset(preset, { ...opts, reduced });
}

type DivProps = Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'exit' | 'ref'>;

export interface PresenceProps extends DivProps {
  show: boolean;
  preset?: MotionPreset;
  side?: MotionSide;
  /** Animate on first render too (default false: things already open at load just appear). */
  appear?: boolean;
  ref?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/**
 * One element that comes and goes. Keeps it mounted while it leaves, so the exit plays.
 * `<Presence show={open} preset="pop" side="bottom" className=… style=…>…</Presence>`
 */
export function Presence({ show, preset = 'fade', side, appear = false, style, ref, children, ...rest }: PresenceProps) {
  const m = useMotionPreset(preset, { side });
  return (
    <AnimatePresence initial={appear}>
      {show && (
        <motion.div ref={ref} initial={m.initial} animate={m.animate} exit={m.exit} style={{ ...m.style, ...style }} {...rest}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * A block that grows from and shrinks to nothing in height (accordions, collapsible sections,
 * helper and error lines, rows added to a list). Content fades as it goes.
 *
 * The fold clips, so shadows under the last row would be cut: `bleed` (px) keeps that much room
 * under the content inside the clip and gives it back below, so the layout doesn't move (a Branch's
 * rows keep their shadows). No caller margin needed.
 */
export function Collapse({ open, appear = false, bleed = 0, className, children, id }: { open: boolean; appear?: boolean; bleed?: number; className?: string; children: ReactNode; id?: string }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <AnimatePresence initial={appear}>
      {open && (
        <motion.div
          id={id}
          className={className}
          style={bleed ? { overflow: 'hidden', marginBottom: -bleed } : { overflow: 'hidden' }}
          initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={reduced ? { opacity: 1, transition: fadeIn } : { height: 'auto', opacity: 1, transition: { height: SPRING.smooth, opacity: { ...fadeIn, delay: 0.04 } } }}
          exit={reduced ? out({ opacity: 0 }) : { height: 0, opacity: 0, transition: { height: { duration: 0.18, ease: EASE_OUT }, opacity: { duration: DURATION.out } } }}
        >
          {bleed ? <div style={{ paddingBottom: bleed }}>{children}</div> : children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Crossfades between versions of the same spot when `id` changes (a button's label and its spinner,
 * a skeleton and the content that replaces it, a count that changes). `mode="popLayout"` keeps the
 * size from jumping while both are present.
 */
export function Swap({ id, className, children }: { id: string | number; className?: string; children: ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={id}
        className={className}
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1, transition: { ...SPRING.snappy, opacity: fadeIn } }}
        exit={reduced ? { opacity: 0, transition: { duration: DURATION.out } } : { opacity: 0, scale: 0.92, transition: { duration: DURATION.out } }}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

/* ─────────────── Stagger: a list that builds in ─────────────── */

/** The layers build-out's numbers (components/layers/motion.ts): 10px travel, 35ms apart, capped. */
export const STAGGER = { travel: 10, step: 0.035, cap: 0.24 } as const;
/**
 * The slow pace: sections unfolding one by one from under the card above them (an agent's rows
 * coming out from under its name card). Longer travel, 80ms apart, capped at 560ms.
 */
export const STAGGER_UNFOLD = { travel: 28, step: 0.08, cap: 0.56 } as const;

export interface StaggerProps {
  /** Seconds before the first item (wait for the shell that holds them to open). */
  delay?: number;
  /** `down` (default): items drop into place from above, as the Team panel's rows. `up`: they rise. */
  from?: 'down' | 'up';
  className?: string;
  /** Classes for each item's wrapper. */
  itemClassName?: string;
  /**
   * `quick` (default): a list building in (STAGGER). `unfold`: slower, each item slides out from
   * under the one above it (STAGGER_UNFOLD); give what sits above the list a higher stacking order.
   */
  pace?: 'quick' | 'unfold';
  children: ReactNode;
}

/**
 * Every direct child slides into place one after another, 35ms apart (the last one never later than
 * 240ms after the first), and they all leave together, quickly. Drop it into anything that opens:
 * a panel's rows, a menu's items, a popover's sections.
 *
 * `<Stagger delay={0.16}>{members.map(m => <MemberRow key={m.id} … />)}</Stagger>`
 */
export function Stagger({ delay = 0.08, from = 'down', className, itemClassName, pace = 'quick', children }: StaggerProps) {
  const reduced = useReducedMotion() ?? false;
  const items = Children.toArray(children);
  const unfold = pace === 'unfold';
  const { travel, step, cap } = unfold ? STAGGER_UNFOLD : STAGGER;
  const y = from === 'down' ? -travel : travel;
  const spring = unfold ? SPRING.smooth : SPRING.snappy;
  return (
    <div className={className}>
      {items.map((child, i) => (
        <motion.div
          key={isValidElement(child) && child.key != null ? child.key : i}
          className={itemClassName}
          // Unfolding, each item passes under the one before it.
          style={unfold ? { position: 'relative', zIndex: items.length - i } : undefined}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y }}
          animate={{
            opacity: 1,
            y: 0,
            transition: reduced ? fadeIn : { ...spring, delay: delay + Math.min(i * step, cap), opacity: { ...fadeIn, delay: delay + Math.min(i * step, cap) } },
          }}
          exit={{ opacity: 0, transition: { duration: DURATION.out, ease: 'easeIn' } }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}

/* ─────────────── Direction: deeper (forward) or back up (back) ─────────────── */

export type MotionDirection = 'forward' | 'back';

/**
 * Turns a depth (0 = the app's home, 1 = a panel opened from it, 2 = one opened from that...) into
 * the direction of the last change, so everything that moves with it moves the same way: going
 * deeper, what leaves goes up and what arrives rises from below; coming back, the reverse.
 */
export function useDirection(depth: number): MotionDirection {
  const prev = useRef(depth);
  const dir = useRef<MotionDirection>('forward');
  if (depth !== prev.current) {
    dir.current = depth > prev.current ? 'forward' : 'back';
    prev.current = depth;
  }
  return dir.current;
}

/** How far things travel vertically when they change with the direction, px. */
export const SLIDE_PX = 14;

/** Variants for an element that arrives / leaves with the direction (pass the direction as `custom`). */
export const slideVariants = {
  enter: (d: MotionDirection) => ({ opacity: 0, y: d === 'back' ? -SLIDE_PX : SLIDE_PX }),
  center: { opacity: 1, y: 0 },
  exit: (d: MotionDirection) => ({ opacity: 0, y: d === 'back' ? SLIDE_PX : -SLIDE_PX }),
};

/**
 * One spot whose content changes with a direction (a window title becoming the open record's name):
 * the old content slides out up (forward) or down (back) while the new slides in from the other side.
 * The box keeps its place; pair with AutoWidth when the new content is wider or narrower.
 */
export function SlideSwap({ id, direction, className, children }: { id: string | number; direction: MotionDirection; className?: string; children: ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <span className={cn('relative inline-flex', className)}>
      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <motion.span
          key={id}
          custom={direction}
          className="inline-flex min-w-0 whitespace-nowrap"
          variants={reduced ? { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } } : slideVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={reduced ? { duration: 0.12 } : { y: SPRING.smooth, opacity: { duration: 0.16 } }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * A box whose width follows its content smoothly (a title island whose text changes, a chip whose
 * label grows). The content is measured as it would lay out on its own; the box springs to that width,
 * so whatever sits beside it slides instead of jumping.
 */
export function AutoWidth({ className, children, max }: { className?: string; children: ReactNode; max?: number }) {
  const reduced = useReducedMotion() ?? false;
  const inner = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number | 'auto'>('auto');
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => setWidth(Math.min(el.offsetWidth, max ?? Infinity));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [max]);
  return (
    <motion.span className={cn('relative inline-flex overflow-hidden', className)} initial={false} animate={{ width }} transition={reduced ? { duration: 0 } : SPRING.smooth}>
      <span ref={inner} className="inline-flex w-max shrink-0 items-center">
        {children}
      </span>
    </motion.span>
  );
}

/**
 * A box whose height follows its content on the smooth spring (a value turning into a taller editor
 * and back, a panel's body when its data arrives). It clips only while it moves, so a focus ring is
 * never cut at rest. Reduced motion: it snaps.
 */
export function AutoHeight({ className, children }: { className?: string; children: ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | 'auto'>('auto');
  const [moving, setMoving] = useState(false);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      setHeight('auto');
      return;
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <motion.div
      className={cn('relative min-w-0', moving && 'overflow-hidden', className)}
      initial={false}
      animate={{ height }}
      transition={reduced ? { duration: 0 } : SPRING.smooth}
      onAnimationStart={() => setMoving(true)}
      onAnimationComplete={() => setMoving(false)}
    >
      <div ref={inner}>{children}</div>
    </motion.div>
  );
}
