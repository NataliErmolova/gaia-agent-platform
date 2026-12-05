'use client';

import '../tokens/tokens.css';
import { useId, useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { DURATION, EASE_OUT, SPRING } from '../motion';

import { toTone, type Tone } from '../vocabulary';

/** The line's colour, by meaning (Tone). Old spellings (`primary`, `ok`...) are read through toTone. */
export type SparklineTone = Tone;

export interface SparklineProps {
  points: number[];
  /** Drawing units across; the line stretches to the box's width either way. */
  width?: number;
  /** Height in px. */
  height?: number;
  /** `line` (default) or `area`: the line over a soft fill that fades to the baseline. */
  variant?: 'line' | 'area';
  /** Colour; a `text-*` class in `className` wins. */
  tone?: SparklineTone;
  /** A dot on the latest point. */
  endDot?: boolean;
  /** What the trend shows, for screen readers ("Sessions, last 30 days"). Without it the line is decorative. */
  label?: string;
  className?: string;
}

const TONE: Record<SparklineTone, string> = {
  neutral: 'text-text-tertiary',
  accent: 'text-[var(--sys-indigo)]',
  info: 'text-[var(--ds-bg-surface-blue-solid-tertiary)]',
  success: 'text-[var(--ds-bg-surface-success-solid-tertiary)]',
  warning: 'text-[var(--ds-bg-surface-warning-solid-tertiary)]',
  danger: 'text-[var(--ds-bg-surface-error-solid-tertiary)]',
};

const PAD = 2;

/**
 * A dependency-free trend line scaled to its own min/max (ui-v2 Sparkline, same props and size).
 * The drawing stretches to the box's width (preserveAspectRatio none) while a non-scaling stroke
 * keeps the line crisp; a flat series sits on the vertical middle. It draws in from the left on
 * mount and morphs to new values; a change in the number of points crossfades instead.
 */
export function Sparkline({ points, width = 100, height = 24, variant = 'line', tone = 'neutral', endDot = false, label, className }: SparklineProps) {
  const reduced = useReducedMotion() ?? false;
  const gradientId = `sys-spark-${useId().replace(/:/g, '')}`;
  const coords = useMemo(() => {
    if (points.length === 0) return [];
    const max = Math.max(...points);
    const min = Math.min(...points);
    const span = max - min;
    const usableH = height - PAD * 2;
    const stepX = points.length > 1 ? width / (points.length - 1) : 0;
    return points.map((v, i) => ({ x: i * stepX, y: span === 0 ? height / 2 : PAD + (1 - (v - min) / span) * usableH }));
  }, [points, width, height]);

  if (coords.length === 0) return null;

  const line = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L${coords[coords.length - 1].x.toFixed(1)} ${height} L0 ${height} Z`;
  const last = coords[coords.length - 1];
  const morph = reduced ? { duration: 0 } : SPRING.smooth;

  return (
    <div
      data-ds-component="Sparkline"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('relative block w-full', TONE[toTone(tone)], className)}
      style={{ height }}
    >
      <motion.svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="block size-full overflow-visible"
        initial={reduced ? { opacity: 0 } : { clipPath: 'inset(0 100% 0 0)' }}
        animate={reduced ? { opacity: 1 } : { clipPath: 'inset(0 0% 0 0)' }}
        transition={reduced ? { duration: DURATION.fade } : { duration: 0.6, ease: EASE_OUT }}
      >
        {variant === 'area' && (
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity={0.22} />
              <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
            </linearGradient>
          </defs>
        )}
        <AnimatePresence initial={false}>
          <motion.g
            key={coords.length}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: DURATION.fade } }}
            exit={{ opacity: 0, transition: { duration: DURATION.out } }}
          >
            {variant === 'area' && <motion.path initial={false} animate={{ d: area }} transition={morph} fill={`url(#${gradientId})`} stroke="none" />}
            <motion.path
              initial={false}
              animate={{ d: line }}
              transition={morph}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </motion.g>
        </AnimatePresence>
      </motion.svg>
      {endDot && (
        // HTML, not SVG: a circle inside the stretched drawing would stretch into an oval.
        <motion.span
          aria-hidden
          className="absolute size-1.5 rounded-full bg-current ring-2 ring-[var(--sys-surface)]"
          style={{ x: '-50%', y: '-50%' }}
          initial={{ opacity: 0, scale: 0.4, left: `${(last.x / width) * 100}%`, top: last.y }}
          animate={{ opacity: 1, scale: 1, left: `${(last.x / width) * 100}%`, top: last.y }}
          transition={reduced ? { duration: DURATION.fade } : { ...morph, opacity: { duration: DURATION.fade, delay: 0.45 }, scale: { ...SPRING.snappy, delay: 0.45 } }}
        />
      )}
    </div>
  );
}
