'use client';

import '../tokens/tokens.css';
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { useAiButton } from '@/components/ui/aiShell';
import { Button } from '../Button/Button';
import { useCompactWhenNarrow } from '../responsive';

/* ─────────────────────────────── Breadcrumb ─────────────────────────────── */

/**
 * design system Breadcrumb (Figma: design system > Breadcrumbs: Link Default / Hover / Active, Person, Icon,
 * Indicators Slash / Arrow / Chevron). The last crumb is the current page (indigo, medium weight).
 */
export interface Crumb {
  label: ReactNode;
  icon?: ReactNode;
  /** Shows a small avatar before the label (Figma "Person"). */
  avatar?: ReactNode;
  onClick?: () => void;
  href?: string;
  /** Preview page only. */
  'data-preview'?: 'hover';
}

export interface BreadcrumbProps {
  items: Crumb[];
  separator?: 'slash' | 'arrow' | 'chevron';
  /** A leading home icon crumb; `main` is the filled indigo circle (Figma Icon State=Main). */
  home?: { icon: ReactNode; onClick?: () => void; label: string; main?: boolean };
  className?: string;
}

const SEP: Record<NonNullable<BreadcrumbProps['separator']>, ReactNode> = {
  slash: (
    <svg viewBox="0 0 10 14" fill="none" aria-hidden className="h-3.5">
      <path d="M7.5 1.5 2.5 12.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ),
  arrow: (
    <svg viewBox="0 0 10 14" fill="currentColor" aria-hidden className="h-3">
      <path d="M3 3.5v7l4.5-3.5z" />
    </svg>
  ),
  chevron: (
    <svg viewBox="0 0 10 14" fill="none" aria-hidden className="h-3">
      <path d="M3.5 3 7 7l-3.5 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};

export function Breadcrumb({ items, separator = 'slash', home, className }: BreadcrumbProps) {
  return (
    <nav aria-label="Breadcrumb" data-ds-component="Breadcrumb" className={cn('flex min-w-0 items-center gap-1', className)}>
      {home && <HomeCrumb {...home} />}
      {items.map((c, i) => {
        const current = i === items.length - 1;
        return (
          <Fragment key={i}>
            {(i > 0 || home) && (
              <span aria-hidden className="flex size-5 shrink-0 items-center justify-center text-[var(--ds-text-default-tertiary)]">
                {SEP[separator]}
              </span>
            )}
            <CrumbLink crumb={c} current={current} />
          </Fragment>
        );
      })}
    </nav>
  );
}

function CrumbLink({ crumb, current }: { crumb: Crumb; current: boolean }) {
  const clickable = !current && (crumb.onClick || crumb.href);
  const ai = useAiButton<HTMLButtonElement>({ ai: clickable && crumb.onClick ? { effect: 'view' } : false, children: crumb.label });
  const cls = cn(
    'inline-flex min-w-0 items-center gap-1 [&_svg]:size-3.5',
    crumb.avatar && 'gap-2',
    current
      ? 'ds-text-p-sm font-medium text-[var(--ds-text-indigo-secondary)] [&_svg]:text-[var(--ds-text-indigo-tertiary)]'
      : 'ds-text-p-sm text-[var(--ds-text-default-secondary)]',
    clickable && 'cursor-pointer hover:text-[var(--ds-text-default-primary)] data-[preview=hover]:text-[var(--ds-text-default-primary)] outline-none focus-visible:underline'
  );
  const body = (
    <>
      {crumb.avatar}
      {crumb.icon}
      <span className="truncate">{crumb.label}</span>
    </>
  );
  if (current) return <span aria-current="page" className={cls}>{body}</span>;
  if (crumb.href) return <a href={crumb.href} className={cls} data-preview={crumb['data-preview']}>{body}</a>;
  if (crumb.onClick)
    return (
      <button type="button" ref={ai.ref} {...ai.props} onClick={crumb.onClick} className={cls} data-preview={crumb['data-preview']}>
        {body}
      </button>
    );
  return <span className={cls}>{body}</span>;
}

function HomeCrumb({ icon, onClick, label, main }: NonNullable<BreadcrumbProps['home']>) {
  const ai = useAiButton<HTMLButtonElement>({ ai: onClick ? { label, effect: 'view' } : false, ariaLabel: label });
  return (
    <button
      type="button"
      ref={ai.ref}
      {...ai.props}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'flex shrink-0 items-center justify-center outline-none',
        main
          ? 'size-8 rounded-full bg-[var(--ds-bg-states-indigo-solid-default)] text-[var(--ds-text-oncolor-primary)] [&_svg]:size-4'
          : 'size-5 rounded-[var(--ds-radius-4xs)] text-[var(--ds-text-default-tertiary)] hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-[var(--ds-text-default-secondary)] [&_svg]:size-3.5',
        'focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]'
      )}
    >
      {icon}
    </button>
  );
}

/* ─────────────────────────────── Pagination ─────────────────────────────── */

/**
 * design system Pagination (Figma: design system > Pagination: 40px page numbers Default / Hover / Active /
 * Disabled, previous / next buttons, Desktop and Mobile). `compact` is the Mobile layout:
 * "Page X of Y" between the arrows.
 */
export interface PaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  /** `auto` (default): page numbers while they fit, "Page 3 of 12" when the box is too narrow. */
  compact?: boolean | 'auto';
  /** Pages shown on each side of the current one before "..." (desktop). */
  siblings?: number;
  className?: string;
  /** Preview page only: pin a page number's hover look. */
  previewHoverPage?: number;
}

function pageList(page: number, count: number, siblings: number): (number | 'gap')[] {
  const out: (number | 'gap')[] = [];
  const start = Math.max(2, page - siblings);
  const end = Math.min(count - 1, page + siblings);
  out.push(1);
  if (start > 2) out.push('gap');
  for (let p = start; p <= end; p++) out.push(p);
  if (end < count - 1) out.push('gap');
  if (count > 1) out.push(count);
  return out;
}

const chevron = (dir: 'left' | 'right') => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden>
    <path d={dir === 'left' ? 'M12 5l-5 5 5 5' : 'M8 5l5 5-5 5'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function Pagination({ page, pageCount, onPageChange, compact = 'auto', siblings = 1, className, previewHoverPage }: PaginationProps) {
  // `auto`: page numbers while they fit, "Page 3 of 12" when the box is too narrow (a phone).
  const [fitRef, tooNarrow] = useCompactWhenNarrow<HTMLElement>(compact === 'auto');
  const prev = (
    <Button intent="ghostGray" icon={chevron('left')} aria-label="Previous page" ai={{ label: 'Previous page', effect: 'view' }} disabled={page <= 1} onClick={() => onPageChange(page - 1)} />
  );
  const next = (
    <Button intent="ghostGray" icon={chevron('right')} aria-label="Next page" ai={{ label: 'Next page', effect: 'view' }} disabled={page >= pageCount} onClick={() => onPageChange(page + 1)} />
  );
  if (compact === true || tooNarrow)
    return (
      <nav ref={fitRef} aria-label="Pagination" data-ds-component="Pagination" className={cn('flex items-center justify-between gap-5', className)}>
        {prev}
        <span className="ds-text-p-sm text-[var(--ds-text-default-secondary)]">
          Page <span className="font-medium text-[var(--ds-text-default-primary)]">{page}</span> of {pageCount}
        </span>
        {next}
      </nav>
    );
  return (
    <nav ref={fitRef} aria-label="Pagination" data-ds-component="Pagination" className={cn('flex items-center justify-between gap-5', className)}>
      {prev}
      <div className="flex items-center">
        {pageList(page, pageCount, siblings).map((p, i) =>
          p === 'gap' ? (
            <span key={`gap-${i}`} className="ds-text-p-sm flex size-10 items-center justify-center text-[var(--ds-text-default-tertiary)]">
              ...
            </span>
          ) : (
            <PageNumber key={p} page={p} active={p === page} onSelect={() => onPageChange(p)} preview={previewHoverPage === p} />
          )
        )}
      </div>
      {next}
    </nav>
  );
}

function PageNumber({ page, active, onSelect, preview }: { page: number; active: boolean; onSelect: () => void; preview?: boolean }) {
  const label = `Page ${page}`;
  const ai = useAiButton<HTMLButtonElement>({ ai: { label, effect: 'view' }, ariaLabel: label });
  return (
    <button
      type="button"
      ref={ai.ref}
      {...ai.props}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      data-preview={preview ? 'hover' : undefined}
      onClick={onSelect}
      className={cn(
        'ds-text-p-sm flex size-10 items-center justify-center rounded-[var(--ds-radius-md)] outline-none transition-colors duration-150 focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]',
        active
          ? 'bg-[var(--ds-bg-states-indigo-accent-default)] font-medium text-[var(--ds-text-indigo-tertiary)]'
          : 'text-[var(--ds-text-default-secondary)] hover:bg-[var(--ds-bg-states-gray-accent-default)] data-[preview=hover]:bg-[var(--ds-bg-states-gray-accent-default)]',
        'disabled:text-[var(--ds-text-default-quaternary)]'
      )}
    >
      {page}
    </button>
  );
}

/* ─────────────────────────────── Progress steps ─────────────────────────────── */

/**
 * design system Progress step (Figma: design system > Progression steps, Type v1 / v2 x Complete / Active /
 * Inactive). `layout="stacked"` (v1): indicator and text, with a 4px bar under each step.
 * `layout="inline"` (v2): indicator and text, then a bar filling the rest of the step.
 */
export interface Step {
  label: ReactNode;
  description?: ReactNode;
  /** Shown in the circle; defaults to a tick when complete and the step number otherwise. */
  icon?: ReactNode;
}

export interface ProgressStepsProps {
  steps: Step[];
  /** Index of the active step; steps before it are complete. */
  current: number;
  layout?: 'stacked' | 'inline';
  className?: string;
}

export function ProgressSteps({ steps, current, layout = 'stacked', className }: ProgressStepsProps) {
  return (
    <ol data-ds-component="ProgressSteps" className={cn('flex w-full gap-4', className)}>
      {steps.map((s, i) => {
        const state = i < current ? 'complete' : i === current ? 'active' : 'inactive';
        const indicator = (
          <span
            className={cn(
              'flex size-10 shrink-0 items-center justify-center rounded-full ds-text-p-sm font-medium [&_svg]:size-4',
              state === 'complete' &&
                'border border-[color:var(--ds-stroke-default-accent-tertiary)] bg-[var(--ds-bg-surface-gray-fill-tertiary)] text-[var(--ds-text-default-secondary)] [box-shadow:var(--ds-shadow-inset-black)]',
              state === 'active' &&
                'border-2 border-[color:var(--ds-stroke-indigo-accent-secondary)] bg-[var(--ds-bg-surface-indigo-solid-tertiary)] bg-clip-padding text-[var(--ds-text-oncolor-primary)]',
              state === 'inactive' && 'border-[1.5px] border-[color:var(--ds-stroke-default-accent-primary)] text-[var(--ds-text-default-secondary)]'
            )}
          >
            {s.icon ??
              (state === 'complete' ? (
                <svg viewBox="0 0 16 16" fill="none" aria-hidden>
                  <path d="M3 8.5 6.5 12 13 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                i + 1
              ))}
          </span>
        );
        const text = (
          <span className="flex min-w-0 flex-col px-4">
            {s.description && (
              <span className={cn('ds-text-p-xs font-medium', state === 'active' ? 'text-[var(--ds-text-default-secondary)]' : 'text-[var(--ds-text-default-tertiary)]')}>
                {s.description}
              </span>
            )}
            <span
              className={cn(
                'ds-text-p-md truncate',
                state === 'active' ? 'font-semibold text-[var(--ds-text-indigo-tertiary)]' : 'font-medium',
                state === 'complete' && 'text-[var(--ds-text-default-primary)]',
                state === 'inactive' && 'text-[var(--ds-text-default-secondary)]'
              )}
            >
              {s.label}
            </span>
          </span>
        );
        const bar = (
          <span
            aria-hidden
            className={cn(
              'block h-1 rounded-full',
              state === 'complete' && 'bg-[var(--ds-bg-surface-indigo-solid-tertiary)]',
              state === 'active' && 'bg-[var(--ds-bg-surface-indigo-fill-secondary)]',
              state === 'inactive' && 'bg-[var(--ds-bg-surface-gray-fill-primary)]'
            )}
          />
        );
        return (
          <li key={i} aria-current={state === 'active' ? 'step' : undefined} className={cn('flex min-w-0 flex-1', layout === 'stacked' ? 'flex-col gap-4' : 'items-center pr-4')}>
            <span className="flex min-w-0 items-center">
              {indicator}
              {text}
            </span>
            {layout === 'stacked' ? bar : <span className="min-w-6 flex-1">{bar}</span>}
          </li>
        );
      })}
    </ol>
  );
}
