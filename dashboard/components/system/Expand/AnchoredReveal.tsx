'use client';

import { motion, useReducedMotion, type HTMLMotionProps, type MotionValue } from 'framer-motion';
import { MOTION } from '../motion';

export interface AnchoredRevealProps extends Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'exit' | 'variants'> {
  open: boolean;
  /** The point in the target's box that faces the trigger, e.g. `25% 100%`. */
  origin?: string | MotionValue<string>;
}

/** A surface reveals from an anchor without unmounting the content it holds. */
export function AnchoredReveal({ open, origin = '50% 100%', style, ...rest }: AnchoredRevealProps) {
  const reduced = useReducedMotion();
  const { enter, leave, fade } = MOTION.anchoredReveal;
  return <motion.div
    {...rest}
    data-ds-component="AnchoredReveal"
    style={{ ...style, transformOrigin: origin }}
    initial={false}
    animate={open ? 'open' : 'closed'}
    variants={{
      open: { opacity: 1, scale: 1, transition: reduced ? fade : enter },
      closed: { opacity: 0, scale: reduced ? 1 : 0.94, transition: leave },
    }}
  />;
}
