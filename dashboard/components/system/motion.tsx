'use client';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { HTMLMotionProps, TargetAndTransition, Transition } from 'framer-motion';
import { Children, isValidElement, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import type { ReactNode, Ref } from 'react';
import { SPRING as LAYERS_SPRING } from '@/components/layers/motion';
export const SPRING = {
    ...LAYERS_SPRING,
    indicator: { type: 'spring', stiffness: 520, damping: 38 },
} as const;
export const MANDATE_BUILD = { lead: 0.8, step: 1.3, draw: 0.7, stamp: 0.6 } as const;
export const MANDATE_BUILD_TOTAL_MS = Math.round((MANDATE_BUILD.lead + 6 * MANDATE_BUILD.step + MANDATE_BUILD.stamp) * 1000);
export const ATTENTION_PULSE = { duration: 1.4, ease: 'easeOut' } as const;
export const WAITING_PULSE = { duration: 1.2, repeat: Infinity, ease: 'easeOut' } as const;
export const DEMO_POINTER = { travel: 0.9, press: 0.16, linger: 0.7, beat: 1.6 } as const;
export const PRESENTATION = { caption: 5, outro: 4 } as const;
export const CHAPTER_SWAP = { out: 0.28, in: 0.4 } as const;
export const SIDE_NAV = { expanded: 232, rail: 72 } as const;
export const DURATION = { in: 0.18, out: 0.12, fade: 0.14 } as const;
export const EASE_OUT: [
    number,
    number,
    number,
    number
] = [0.16, 1, 0.3, 1];
export const EASE_IN: [
    number,
    number,
    number,
    number
] = [0.4, 0, 1, 1];
export const DRAG = {
    reflow: { ms: 300, ease: 'cubic-bezier(0.45, 0, 0.2, 1)' },
    settle: { ms: 320, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    lift: { ms: 200, scale: 1.03, into: 0.86 },
    fade: { ms: 160, reduced: 120 },
} as const;
export const MOTION = {
    scrim: { duration: 0.2 },
    scrimSlow: { duration: 0.3 },
    recede: { duration: 0.32, ease: EASE_OUT },
    recedeStack: { duration: 0.4, ease: EASE_OUT },
    layerIn: { page: { duration: 0.34, ease: EASE_OUT }, stack: { duration: 0.45, ease: EASE_OUT } },
    layerOut: { duration: 0.26, ease: EASE_IN },
    modal: { duration: 0.26, ease: EASE_OUT },
    confirm: { duration: 0.24, ease: EASE_OUT },
    sheet: { duration: 0.3, ease: EASE_OUT },
    drawer: { fade: { duration: 0.18 }, fadeOutDelay: 0.12, sinkDelay: 0.08, contentDelay: 0.06, contentOut: { duration: 0.2, ease: EASE_IN } },
    anchoredReveal: {
        enter: { type: 'spring', stiffness: 260, damping: 28 },
        leave: { duration: 0.15, ease: [0.4, 0, 0.2, 1] },
        fade: { duration: 0.2, ease: [0.4, 0, 0.2, 1] },
    },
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
export const DIM = {
    dialog: 'bg-black/40',
    soft: 'bg-black/25',
    confirm: 'bg-black/35',
} as const;
export type MotionPreset = 'pop' | 'hint' | 'fade' | 'rise' | 'grow' | 'dialog' | 'sheet';
export type MotionSide = 'top' | 'bottom' | 'left' | 'right';
const ORIGIN: Record<MotionSide, string> = { bottom: 'top center', top: 'bottom center', left: 'center right', right: 'center left' };
const NUDGE: Record<MotionSide, {
    x?: number;
    y?: number;
}> = { bottom: { y: -4 }, top: { y: 4 }, left: { x: 4 }, right: { x: -4 } };
interface PresetMotion {
    initial: TargetAndTransition;
    animate: TargetAndTransition;
    exit: TargetAndTransition;
    style?: {
        transformOrigin?: string;
    };
}
const out = (t: TargetAndTransition): TargetAndTransition => ({ ...t, transition: { duration: DURATION.out, ease: 'easeIn' } });
const fadeIn: Transition = { duration: DURATION.fade, ease: 'easeOut' };
export function motionPreset(preset: MotionPreset, { side = 'bottom', reduced = false }: {
    side?: MotionSide;
    reduced?: boolean;
} = {}): PresetMotion {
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
export function useMotionPreset(preset: MotionPreset, opts: {
    side?: MotionSide;
} = {}): PresetMotion {
    const reduced = useReducedMotion() ?? false;
    return motionPreset(preset, { ...opts, reduced });
}
type DivProps = Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'exit' | 'ref'>;
export interface PresenceProps extends DivProps {
    show: boolean;
    preset?: MotionPreset;
    side?: MotionSide;
    appear?: boolean;
    ref?: Ref<HTMLDivElement>;
    children: ReactNode;
}
export function Presence({ show, preset = 'fade', side, appear = false, style, ref, children, ...rest }: PresenceProps) {
    const m = useMotionPreset(preset, { side });
    return (<AnimatePresence initial={appear}>
      {show && (<motion.div ref={ref} initial={m.initial} animate={m.animate} exit={m.exit} style={{ ...m.style, ...style }} {...rest}>
          {children}
        </motion.div>)}
    </AnimatePresence>);
}
export function Collapse({ open, appear = false, bleed = 0, className, children, id }: {
    open: boolean;
    appear?: boolean;
    bleed?: number;
    className?: string;
    children: ReactNode;
    id?: string;
}) {
    const reduced = useReducedMotion() ?? false;
    return (<AnimatePresence initial={appear}>
      {open && (<motion.div id={id} className={className} style={bleed ? { overflow: 'hidden', marginBottom: -bleed } : { overflow: 'hidden' }} initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }} animate={reduced ? { opacity: 1, transition: fadeIn } : { height: 'auto', opacity: 1, transition: { height: SPRING.smooth, opacity: { ...fadeIn, delay: 0.04 } } }} exit={reduced ? out({ opacity: 0 }) : { height: 0, opacity: 0, transition: { height: { duration: 0.18, ease: EASE_OUT }, opacity: { duration: DURATION.out } } }}>
          {bleed ? <div style={{ paddingBottom: bleed }}>{children}</div> : children}
        </motion.div>)}
    </AnimatePresence>);
}
export function Swap({ id, className, children }: {
    id: string | number;
    className?: string;
    children: ReactNode;
}) {
    const reduced = useReducedMotion() ?? false;
    return (<AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={id} className={className} initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1, transition: { ...SPRING.snappy, opacity: fadeIn } }} exit={reduced ? { opacity: 0, transition: { duration: DURATION.out } } : { opacity: 0, scale: 0.92, transition: { duration: DURATION.out } }}>
        {children}
      </motion.span>
    </AnimatePresence>);
}
export const STAGGER = { travel: 10, step: 0.035, cap: 0.24 } as const;
export const STAGGER_UNFOLD = { travel: 28, step: 0.08, cap: 0.56 } as const;
export interface StaggerProps {
    delay?: number;
    from?: 'down' | 'up';
    className?: string;
    itemClassName?: string;
    pace?: 'quick' | 'unfold';
    children: ReactNode;
}
export function Stagger({ delay = 0.08, from = 'down', className, itemClassName, pace = 'quick', children }: StaggerProps) {
    const reduced = useReducedMotion() ?? false;
    const items = Children.toArray(children);
    const unfold = pace === 'unfold';
    const { travel, step, cap } = unfold ? STAGGER_UNFOLD : STAGGER;
    const y = from === 'down' ? -travel : travel;
    const spring = unfold ? SPRING.smooth : SPRING.snappy;
    return (<div className={className}>
      {items.map((child, i) => (<motion.div key={isValidElement(child) && child.key != null ? child.key : i} className={itemClassName} style={unfold ? { position: 'relative', zIndex: items.length - i } : undefined} initial={reduced ? { opacity: 0 } : { opacity: 0, y }} animate={{
                opacity: 1,
                y: 0,
                transition: reduced ? fadeIn : { ...spring, delay: delay + Math.min(i * step, cap), opacity: { ...fadeIn, delay: delay + Math.min(i * step, cap) } },
            }} exit={{ opacity: 0, transition: { duration: DURATION.out, ease: 'easeIn' } }}>
          {child}
        </motion.div>))}
    </div>);
}
export type MotionDirection = 'forward' | 'back';
export function useDirection(depth: number): MotionDirection {
    const prev = useRef(depth);
    const dir = useRef<MotionDirection>('forward');
    if (depth !== prev.current) {
        dir.current = depth > prev.current ? 'forward' : 'back';
        prev.current = depth;
    }
    return dir.current;
}
export const SLIDE_PX = 14;
export const slideVariants = {
    enter: (d: MotionDirection) => ({ opacity: 0, y: d === 'back' ? -SLIDE_PX : SLIDE_PX }),
    center: { opacity: 1, y: 0 },
    exit: (d: MotionDirection) => ({ opacity: 0, y: d === 'back' ? SLIDE_PX : -SLIDE_PX }),
};
export function SlideSwap({ id, direction, className, children }: {
    id: string | number;
    direction: MotionDirection;
    className?: string;
    children: ReactNode;
}) {
    const reduced = useReducedMotion() ?? false;
    return (<span className={cn('relative inline-flex', className)}>
      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <motion.span key={id} custom={direction} className="inline-flex min-w-0 whitespace-nowrap" variants={reduced ? { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } } : slideVariants} initial="enter" animate="center" exit="exit" transition={reduced ? { duration: 0.12 } : { y: SPRING.smooth, opacity: { duration: 0.16 } }}>
          {children}
        </motion.span>
      </AnimatePresence>
    </span>);
}
export function AutoWidth({ className, children, max }: {
    className?: string;
    children: ReactNode;
    max?: number;
}) {
    const reduced = useReducedMotion() ?? false;
    const inner = useRef<HTMLSpanElement>(null);
    const [width, setWidth] = useState<number | 'auto'>('auto');
    useLayoutEffect(() => {
        const el = inner.current;
        if (!el)
            return;
        const measure = () => setWidth(Math.min(el.offsetWidth, max ?? Infinity));
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [max]);
    return (<motion.span className={cn('relative inline-flex overflow-hidden', className)} initial={false} animate={{ width }} transition={reduced ? { duration: 0 } : SPRING.smooth}>
      <span ref={inner} className="inline-flex w-max shrink-0 items-center">
        {children}
      </span>
    </motion.span>);
}
export function AutoHeight({ className, children }: {
    className?: string;
    children: ReactNode;
}) {
    const reduced = useReducedMotion() ?? false;
    const inner = useRef<HTMLDivElement>(null);
    const [height, setHeight] = useState<number | 'auto'>('auto');
    const [moving, setMoving] = useState(false);
    useLayoutEffect(() => {
        const el = inner.current;
        if (!el)
            return;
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
    return (<motion.div className={cn('relative min-w-0', moving && 'overflow-hidden', className)} initial={false} animate={{ height }} transition={reduced ? { duration: 0 } : SPRING.smooth} onAnimationStart={() => setMoving(true)} onAnimationComplete={() => setMoving(false)}>
      <div ref={inner}>{children}</div>
    </motion.div>);
}
