'use client';

import { Fragment, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { SPRING, WAITING_PULSE } from '../motion';

/*
  StepTrail (added for the Control Tower demo, 2026-12-05): a small, one-line progress trail for a
  card (what happened to one caught mistake: Stopped → Paused → Approval → Fixed). ProgressSteps is the
  page-sized stepper; this one fits in a row. Done steps carry a tick, the active one a pulsing mark in
  the step's tone, the rest are muted. A step that becomes done fills its connector; nothing jumps.
*/

export type StepTrailState = 'done' | 'active' | 'todo';
export interface StepTrailStep {
  label: string;
  state: StepTrailState;
  /** Colour of the active mark (done steps are always success). */
  tone?: 'warning' | 'danger' | 'info';
}

const ACTIVE: Record<NonNullable<StepTrailStep['tone']>, string> = {
  warning: 'bg-[var(--ds-bg-states-warning-solid-default)]',
  danger: 'bg-[var(--ds-bg-states-error-solid-default)]',
  info: 'bg-[var(--ds-bg-states-indigo-solid-default)]',
};

export function StepTrail({ steps, 'aria-label': label = 'Progress' }: { steps: StepTrailStep[]; 'aria-label'?: string }): ReactNode {
  const reduced = useReducedMotion() ?? false;
  return (
    <ol data-ds-component="StepTrail" aria-label={label} className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      {steps.map((s, i) => (
        <Fragment key={s.label}>
          {i > 0 && (
            <span aria-hidden className="relative h-0.5 w-4 overflow-hidden rounded-full bg-[var(--ds-bg-states-gray-accent-default)]">
              <motion.span className="absolute inset-0 origin-left rounded-full bg-[var(--ds-bg-states-success-solid-default)]"
                initial={false} animate={{ scaleX: s.state === 'todo' ? 0 : 1 }} transition={reduced ? { duration: 0 } : SPRING.smooth} />
            </span>
          )}
          <li className="flex items-center gap-1.5" aria-current={s.state === 'active' ? 'step' : undefined}>
            <span className={cn(
              'relative flex size-4 shrink-0 items-center justify-center rounded-full transition-colors duration-200',
              s.state === 'done' && 'bg-[var(--ds-bg-states-success-solid-default)] text-[var(--ds-text-oncolor-primary)]',
              s.state === 'active' && ACTIVE[s.tone ?? 'info'],
              s.state === 'todo' && 'border-[1.5px] border-[color:var(--ds-stroke-default-accent-primary)]'
            )}>
              {s.state === 'done' && (
                <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-2.5">
                  <path d="M3 8.5 6.5 12 13 4.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
              {s.state === 'active' && !reduced && (
                <motion.span aria-hidden className={cn('absolute inset-0 rounded-full', ACTIVE[s.tone ?? 'info'])}
                  animate={{ scale: [1, 1.9], opacity: [0.5, 0] }} transition={WAITING_PULSE} />
              )}
            </span>
            <span className={cn('ds-text-p-xs whitespace-nowrap',
              s.state === 'done' && 'text-text-secondary',
              s.state === 'active' && 'font-semibold text-text-primary',
              s.state === 'todo' && 'text-text-tertiary')}>
              {s.label}
            </span>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
