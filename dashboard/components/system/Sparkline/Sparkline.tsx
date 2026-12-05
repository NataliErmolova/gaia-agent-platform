'use client';
import '../tokens/tokens.css';
import { useId, useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { DURATION, EASE_OUT, SPRING } from '../motion';
import { toTone, type Tone } from '../vocabulary';
export type SparklineTone = Tone;
export interface SparklineProps {
    points: number[];
    width?: number;
    height?: number;
    variant?: 'line' | 'area';
    tone?: SparklineTone;
    endDot?: boolean;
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
export function Sparkline({ points, width = 100, height = 24, variant = 'line', tone = 'neutral', endDot = false, label, className }: SparklineProps) {
    const reduced = useReducedMotion() ?? false;
    const gradientId = `sys-spark-${useId().replace(/:/g, '')}`;
    const coords = useMemo(() => {
        if (points.length === 0)
            return [];
        const max = Math.max(...points);
        const min = Math.min(...points);
        const span = max - min;
        const usableH = height - PAD * 2;
        const stepX = points.length > 1 ? width / (points.length - 1) : 0;
        return points.map((v, i) => ({ x: i * stepX, y: span === 0 ? height / 2 : PAD + (1 - (v - min) / span) * usableH }));
    }, [points, width, height]);
    if (coords.length === 0)
        return null;
    const line = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const area = `${line} L${coords[coords.length - 1].x.toFixed(1)} ${height} L0 ${height} Z`;
    const last = coords[coords.length - 1];
    const morph = reduced ? { duration: 0 } : SPRING.smooth;
    return (<div data-ds-component="Sparkline" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} className={cn('relative block w-full', TONE[toTone(tone)], className)} style={{ height }}>
      <motion.svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="block size-full overflow-visible" initial={reduced ? { opacity: 0 } : { clipPath: 'inset(0 100% 0 0)' }} animate={reduced ? { opacity: 1 } : { clipPath: 'inset(0 0% 0 0)' }} transition={reduced ? { duration: DURATION.fade } : { duration: 0.6, ease: EASE_OUT }}>
        {variant === 'area' && (<defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity={0.22}/>
              <stop offset="100%" stopColor="currentColor" stopOpacity={0}/>
            </linearGradient>
          </defs>)}
        <AnimatePresence initial={false}>
          <motion.g key={coords.length} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: DURATION.fade } }} exit={{ opacity: 0, transition: { duration: DURATION.out } }}>
            {variant === 'area' && <motion.path initial={false} animate={{ d: area }} transition={morph} fill={`url(#${gradientId})`} stroke="none"/>}
            <motion.path initial={false} animate={{ d: line }} transition={morph} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
          </motion.g>
        </AnimatePresence>
      </motion.svg>
      {endDot && (<motion.span aria-hidden className="absolute size-1.5 rounded-full bg-current ring-2 ring-[var(--sys-surface)]" style={{ x: '-50%', y: '-50%' }} initial={{ opacity: 0, scale: 0.4, left: `${(last.x / width) * 100}%`, top: last.y }} animate={{ opacity: 1, scale: 1, left: `${(last.x / width) * 100}%`, top: last.y }} transition={reduced ? { duration: DURATION.fade } : { ...morph, opacity: { duration: DURATION.fade, delay: 0.45 }, scale: { ...SPRING.snappy, delay: 0.45 } }}/>)}
    </div>);
}
