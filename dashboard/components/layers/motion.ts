import type { Transition, Variants } from 'framer-motion';

/**
 * The layer system's motion, in one place (DS-SPEC section 3). Four springs and nothing else: every
 * move in the app is one of them, so the whole app moves with one physics. Springs, not tweens,
 * because every move here is started by a hand that may change its mind: a spring keeps the
 * velocity it has and re-aims, a tween restarts from zero.
 *
 * Damping ratio is damping / (2 * sqrt(stiffness)) at mass 1.
 *
 * Only transform, opacity and a shell's clip move. The clip keeps one corner radius throughout, so
 * no layer ever changes shape between a pill and a rectangle.
 */
export const SPRING = {
  /** Small things that answer a hand at once: a press, a chip, a pill slotting in. Ratio 0.89. */
  snappy: { type: 'spring', stiffness: 500, damping: 40 },
  /** Surfaces that grow or travel: a shell unfolding, a card growing into the window. Ratio 0.95. */
  smooth: { type: 'spring', stiffness: 320, damping: 34 },
  /**
   * The one lively move: an icon flying to its panel's corner, a card arriving in the grid. Ratio
   * 0.73, an overshoot of about 3.5%: it lands with a small settle, never a wobble.
   */
  bouncy: { type: 'spring', stiffness: 400, damping: 29 },
  /**
   * Going back: critically damped (ratio 1.0), so a shell shrinking into its trigger never carries
   * past its smallest box and rounds into a pill, and an icon lands on its home without a bounce.
   */
  settle: { type: 'spring', stiffness: 420, damping: 41 },
  /**
   * A part carried between two places (a card's name flying to its window's corner and back):
   * stiff and critically damped (ratio ~1.0), and it stops as soon as it is visually there, so the
   * landing is firm with no slow creep over the last pixels. About 250ms.
   */
  fly: { type: 'spring', stiffness: 640, damping: 52, restDelta: 0.004, restSpeed: 0.05 },
} as const satisfies Record<string, Transition>;

/**
 * A part gliding from one place to another (a card's name rising into its window's corner): one
 * timed, decelerating move with no spring tail, so it arrives smoothly instead of creeping or
 * snapping the last pixels.
 */
export const GLIDE: Transition = { duration: 0.46, ease: [0.22, 1, 0.36, 1] };

/** The shell's spring (kept for the callers that name it). */
export const LAYER_SPRING: Transition = SPRING.smooth;

/** The closing spring (kept for the callers that name it). */
export const LAYER_SPRING_SETTLE: Transition = SPRING.settle;

/** The radius every unfolding shell keeps while it grows and shrinks (`--radius-max`, 32px). */
export const SHELL_RADIUS_PX = 32;

/** A tray's edge (its 1px border), drawn as a ring while the shell is clipped. */
export const SHELL_EDGE_PX = 1;

/**
 * One object in two places (boxMorph): the share of the move over which the arriving element fades
 * up over the one it replaces. Both stand in the same box at that point, with the picture in the same
 * place, so the eye sees one object change its dress, not two objects swap.
 */
export const MORPH_FADE_SHARE = 0.3;

/**
 * The smallest box the shell starts from and shrinks back to: three times its radius, so every side
 * keeps a straight stretch between its two 32px corners and the shell never reads as a pill (at
 * twice the radius the corners meet and it would).
 */
export const SHELL_MIN_PX = SHELL_RADIUS_PX * 3;

/**
 * The open, in order (seconds from the press): the icon leaves first; the shell follows it out of
 * the trigger; the header slots in once the shell has most of its size; the contents follow, one
 * after another.
 */
export const OPEN_TIMING = {
  /** The shell starts after the icon, so the icon visibly leads the way to the corner. */
  shell: 0.05,
  /** The shell fades up over its first frames, so its smallest box never pops in. */
  shellFade: 0.12,
  /** When the header pill and the close button slot in. */
  header: 0.16,
  /** When the first content surface slots in. */
  contents: 0.22,
  /** The gap between one content surface and the next (the spec's 30 to 40 ms). */
  stagger: 0.035,
  /** The last surface starts no later than this after the first (the doctrine's stagger cap). */
  staggerCap: 0.24,
  /** The travelling icon hands over from the trigger's look to the title's glyph. */
  handover: { delay: 0.06, duration: 0.16 },
} as const;

/** How far a header or content surface travels as it slots in, in px (the spec's 8 to 12). */
export const SLOT_TRAVEL_PX = 10;

/**
 * The close (seconds from the press): everything inside leaves at once and quickly (exits do not
 * stagger); the shell starts shrinking while they fade, and fades itself as it reaches the
 * trigger, where the trigger's own icon takes over.
 */
export const CLOSE_TIMING = {
  /** Each surface's fade out. */
  item: 0.11,
  /** The shell starts back to the trigger this long after the press. */
  shell: 0.06,
  /** The shell's own fade, at the end of its way back. */
  shellFade: { delay: 0.16, duration: 0.14 },
  /** The trigger's look comes back on the travelling icon as it lands. */
  handover: { delay: 0.1, duration: 0.14 },
} as const;

/** Leaving: a short ease-in tween, never a spring (nothing to settle). */
export const SLOT_OUT: Transition = { duration: CLOSE_TIMING.item, ease: [0.4, 0, 1, 1] };

/** The shadow layer: it fades in once the shell has landed and out first on the way back. */
export const SHADOW_IN: Transition = { duration: 0.2, ease: [0, 0, 0.2, 1] };
// Out before the shell starts shrinking (CLOSE_TIMING.shell), so no shadow is left around a box
// that is no longer there.
export const SHADOW_OUT: Transition = { duration: 0.06, ease: [0.4, 0, 1, 1] };

/**
 * The floating action island (ActionIsland): it rises from below its panel's edge (its own height
 * and a little more, so it starts out of sight under the clip) on the lively spring, a touch small,
 * and drops back on a short ease-in when it is no longer needed. Its blurred footer fades with it.
 */
export const ISLAND_MOTION = {
  travel: '140%',
  scale: 0.96,
  in: SPRING.bouncy,
  footerIn: { duration: 0.2, ease: [0, 0, 0.2, 1] },
  out: { duration: 0.16, ease: [0.4, 0, 1, 1] },
} as const satisfies Record<string, Transition | string | number>;

/**
 * One face of an island giving way to another in the same place (the Contact Center footer's swap
 * between its composer and its take-over button, `components/chat/input/Footer.tsx`): the leaving
 * face fades and shrinks a little while the arriving one fades up from the same size, 200 ms.
 */
export const ISLAND_SWAP = {
  scale: 0.95,
  transition: { duration: 0.2, ease: [0, 0, 0.2, 1] },
} as const satisfies Record<string, Transition | number>;

/** Reduced motion: an instant crossfade, nothing travels or grows. */
export const REDUCED_FADE: Transition = { duration: 0.15, ease: 'linear' };

/** The delay of the n-th surface slotting in, capped so a long list never trails. */
export function slotDelay(index: number) {
  return OPEN_TIMING.contents + Math.min(index * OPEN_TIMING.stagger, OPEN_TIMING.staggerCap);
}

/**
 * A card in a list that changes under the hand (search, loading): it arrives with a small rise
 * and leaves shrinking in place, quickly, while its neighbours close the gap. Pair it with
 * `AnimatePresence mode="popLayout"` and `layout="position"` on each card (position only, so a
 * card is moved and never stretched), with `LIST_REFLOW` as the layout transition.
 */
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

/** The same card under reduced motion: opacity alone, nothing moves. */
export const CARD_PRESENCE_REDUCED: Variants = {
  hidden: { opacity: 0 },
  shown: { opacity: 1, transition: REDUCED_FADE },
  gone: { opacity: 0, transition: REDUCED_FADE },
};

/** The neighbours closing a gap or making room: a list's layout transition. */
export const LIST_REFLOW: Transition = SPRING.smooth;

/**
 * A placeholder handing over to what it stood for: the skeleton fades out as the real thing fades
 * in over it, overlapping so there is never an empty frame.
 */
export const SKELETON_OUT: Transition = { duration: 0.18, ease: [0.4, 0, 1, 1] };
export const CONTENT_IN: Transition = { duration: 0.22, ease: [0, 0, 0.2, 1] };

/**
 * One view replacing another along a direction (the previous and next arrows): the new one comes in
 * from the side the arrow points to, the old one leaves the other way. `custom` is +1 (next) or -1
 * (previous). Travel is short: the arrow says where, the slide only confirms it.
 */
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

/**
 * A side layer arriving after the surface it belongs to (the agent's tray beside the preview, the
 * arrows on it): from its own side, `from` px away, once the preview has most of its size.
 */
export function sideIn(from: number, shown: boolean, delay = 0.12) {
  return {
    initial: { opacity: 0, x: from },
    animate: shown ? { opacity: 1, x: 0 } : { opacity: 0, x: from },
    transition: shown ? { ...SPRING.bouncy, delay } : { ...SPRING.settle, delay: 0 },
  };
}
