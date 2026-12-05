'use client';
import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { DURATION, SPRING } from '../motion';
export interface HeroIconsItem {
    key: string;
    icon: ReactNode;
    iconBg?: string;
}
export interface HeroIconsProps {
    items: HeroIconsItem[];
    variant?: 'line' | 'filled';
    className?: string;
}
const SIZE = [
    'size-14 rounded-[18px] [&_svg]:size-6 sm-layout:size-20 sm-layout:rounded-[24px] sm-layout:[&_svg]:size-9',
    'size-12 rounded-2xl [&_svg]:size-5 sm-layout:size-16 sm-layout:rounded-[20px] sm-layout:[&_svg]:size-7',
    'size-10 rounded-xl [&_svg]:size-4 sm-layout:size-12 sm-layout:rounded-2xl sm-layout:[&_svg]:size-5',
    'size-8 rounded-[10px] [&_svg]:size-3.5 sm-layout:size-10 sm-layout:rounded-xl sm-layout:[&_svg]:size-4',
] as const;
const STEP = 0.06;
export function HeroIcons({ items, variant = 'line', className }: HeroIconsProps) {
    const reduced = useReducedMotion() ?? false;
    const mid = (items.length - 1) / 2;
    const far = Math.ceil(mid);
    return (<div aria-hidden data-ds-component="HeroIcons" data-ai-skip="decoration" className={cn('pointer-events-none flex items-center justify-center gap-2 py-2 sm-layout:gap-3', className)}>
      {items.map((item, i) => {
            const away = Math.round(Math.abs(i - mid));
            return (<motion.span key={item.key} initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1, transition: reduced ? { duration: DURATION.in } : { ...SPRING.smooth, delay: away * STEP, opacity: { duration: DURATION.in, delay: away * STEP } } }} exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.9, transition: { duration: DURATION.out, delay: (far - away) * STEP } }} className={cn('flex shrink-0 items-center justify-center', SIZE[Math.min(away, SIZE.length - 1)], variant === 'filled'
                    ? cn('text-generic-white shadow-depth-3 dark:shadow-none', item.iconBg)
                    : cn('border-gradient-v2', away === 0 ? 'text-text-primary' : 'text-text-tertiary'))}>
            {item.icon}
          </motion.span>);
        })}
    </div>);
}
