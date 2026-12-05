import type { Transition, Variants } from 'framer-motion';
export const SPRING = {
    snappy: { type: 'spring', stiffness: 500, damping: 40 },
    smooth: { type: 'spring', stiffness: 320, damping: 34 },
    bouncy: { type: 'spring', stiffness: 400, damping: 29 },
    settle: { type: 'spring', stiffness: 420, damping: 41 },
    fly: { type: 'spring', stiffness: 640, damping: 52, restDelta: 0.004, restSpeed: 0.05 },
} as const satisfies Record<string, Transition>;
export const GLIDE: Transition = { duration: 0.46, ease: [0.22, 1, 0.36, 1] };
export const LAYER_SPRING: Transition = SPRING.smooth;
export const LAYER_SPRING_SETTLE: Transition = SPRING.settle;
export const SHELL_RADIUS_PX = 32;
export const SHELL_EDGE_PX = 1;
export const MORPH_FADE_SHARE = 0.3;
export const SHELL_MIN_PX = SHELL_RADIUS_PX * 3;
export const OPEN_TIMING = {
    shell: 0.05,
    shellFade: 0.12,
    header: 0.16,
    contents: 0.22,
    stagger: 0.035,
    staggerCap: 0.24,
    handover: { delay: 0.06, duration: 0.16 },
} as const;
export const SLOT_TRAVEL_PX = 10;
export const CLOSE_TIMING = {
    item: 0.11,
    shell: 0.06,
    shellFade: { delay: 0.16, duration: 0.14 },
    handover: { delay: 0.1, duration: 0.14 },
} as const;
export const SLOT_OUT: Transition = { duration: CLOSE_TIMING.item, ease: [0.4, 0, 1, 1] };
export const SHADOW_IN: Transition = { duration: 0.2, ease: [0, 0, 0.2, 1] };
export const SHADOW_OUT: Transition = { duration: 0.06, ease: [0.4, 0, 1, 1] };
export const ISLAND_MOTION = {
    travel: '140%',
    scale: 0.96,
    in: SPRING.bouncy,
    footerIn: { duration: 0.2, ease: [0, 0, 0.2, 1] },
    out: { duration: 0.16, ease: [0.4, 0, 1, 1] },
} as const satisfies Record<string, Transition | string | number>;
export const ISLAND_SWAP = {
    scale: 0.95,
    transition: { duration: 0.2, ease: [0, 0, 0.2, 1] },
} as const satisfies Record<string, Transition | number>;
export const REDUCED_FADE: Transition = { duration: 0.15, ease: 'linear' };
export function slotDelay(index: number) {
    return OPEN_TIMING.contents + Math.min(index * OPEN_TIMING.stagger, OPEN_TIMING.staggerCap);
}
export const CARD_PRESENCE: Variants = {
    hidden: { opacity: 0, scale: 0.94, y: 8 },
    shown: (index: number = 0) => ({
        opacity: 1,
        scale: 1,
        y: 0,
        transition: { ...SPRING.bouncy, delay: Math.min(index * 0.03, 0.18) },
    }),
    gone: { opacity: 0, scale: 0.92, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } },
};
export const CARD_PRESENCE_REDUCED: Variants = {
    hidden: { opacity: 0 },
    shown: { opacity: 1, transition: REDUCED_FADE },
    gone: { opacity: 0, transition: REDUCED_FADE },
};
export const LIST_REFLOW: Transition = SPRING.smooth;
export const SKELETON_OUT: Transition = { duration: 0.18, ease: [0.4, 0, 1, 1] };
export const CONTENT_IN: Transition = { duration: 0.22, ease: [0, 0, 0.2, 1] };
export const STEP_TRAVEL_PX = 48;
export const STEP_SLIDE: Variants = {
    enter: (direction: number = 1) => ({ opacity: 0, x: direction * STEP_TRAVEL_PX }),
    center: { opacity: 1, x: 0, transition: { x: SPRING.smooth, opacity: CONTENT_IN } },
    exit: (direction: number = 1) => ({
        opacity: 0,
        x: direction * -STEP_TRAVEL_PX,
        transition: { x: SPRING.settle, opacity: SKELETON_OUT },
    }),
};
export const STEP_SLIDE_REDUCED: Variants = {
    enter: { opacity: 0 },
    center: { opacity: 1, transition: REDUCED_FADE },
    exit: { opacity: 0, transition: REDUCED_FADE },
};
export function sideIn(from: number, shown: boolean, delay = 0.12) {
    return {
        initial: { opacity: 0, x: from },
        animate: shown ? { opacity: 1, x: 0 } : { opacity: 0, x: from },
        transition: shown ? { ...SPRING.bouncy, delay } : { ...SPRING.settle, delay: 0 },
    };
}
