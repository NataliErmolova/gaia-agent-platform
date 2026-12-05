'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { useAiButton, useMergedRef } from '@/components/ui/aiShell';

/*
  Row family (promoted from the Products rebuild's candidates, 2026-11-26; same looks).

  Rows: the raised list items of a panel (a table, a tool, a source, a teammate). White on the tray
  or well they sit in, 24px corners, 16px in: a leading disc (an avatar or an IconDisc), a title
  over a quieter line, an optional trailing label and chevron.

    Row        shows something
    RowButton  acts (opens, picks); its role can be overridden (`option` in a listbox)
    AddNewRow  the 56px "Add ..." row with its tinted plus disc
    IconDisc   a row's 40px leading disc holding a section glyph

  Rows and their discs carry the panel build-out's marks (`data-unfold-slot`, `data-unfold-origin`)
  so an AppPanel unfolding out of a row starts from its disc.
*/

export interface RowContentProps {
  leading?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  /** A quiet label before the chevron ("Admin"). */
  trailing?: ReactNode;
  /** Leads somewhere: the chevron at the end. */
  chevron?: boolean;
  titleId?: string;
  subId?: string;
}

/** The trailing chevron of a row that opens something (moves a little on the row's hover). */
export const RowChevron = (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-4 shrink-0 text-[var(--ds-text-default-tertiary)] transition-transform duration-150 group-hover/row:translate-x-0.5">
    <path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function RowContent({ leading, title, sub, trailing, chevron, titleId, subId }: RowContentProps) {
  return (
    <>
      {leading}
      <span className="flex min-w-0 flex-1 flex-col">
        <span id={titleId} data-row-title="" className="ds-text-p-md truncate font-medium text-[var(--ds-text-default-primary)] group-disabled/row:text-[var(--ds-text-default-quaternary)]">
          {title}
        </span>
        {sub && (
          <span id={subId} data-row-sub="" className="ds-text-p-xs flex min-w-0 text-[var(--ds-text-default-tertiary)] group-disabled/row:text-[var(--ds-text-default-quaternary)]">
            {sub}
          </span>
        )}
      </span>
      {trailing && <span className="ds-text-p-sm shrink-0 text-[var(--ds-text-default-tertiary)]">{trailing}</span>}
      {chevron && RowChevron}
    </>
  );
}

const ROW =
  'group/row relative flex w-full min-w-0 shrink-0 items-center gap-3 rounded-[24px] ds-ring bg-bg-solid-primary p-4 text-left [box-shadow:var(--sys-shadow-card)] transition-[box-shadow,background-color,transform] duration-150';
const ACTS = cn(
  'cursor-pointer outline-none hover:[box-shadow:var(--sys-shadow-raised)] active:scale-[0.99] focus-visible:![box-shadow:var(--ds-shadow-focus-primary)]',
  'disabled:cursor-not-allowed disabled:bg-[var(--ds-bg-surface-gray-fill-quaternary)] disabled:shadow-none disabled:active:scale-100'
);
const SELECTED = '![box-shadow:var(--ds-shadow-focus-primary)]';

export interface RowProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'>, RowContentProps {
  /** The current one: the indigo halo. */
  selected?: boolean;
  ref?: Ref<HTMLDivElement>;
}

/** A row that only shows something. */
export function Row({ leading, title, sub, trailing, chevron, titleId, subId, selected, className, ref, ...rest }: RowProps) {
  return (
    <div ref={ref} data-layer="row" data-unfold-slot="" data-ds-component="Row" className={cn(ROW, selected && SELECTED, className)} {...rest}>
      <RowContent {...{ leading, title, sub, trailing, chevron, titleId, subId }} />
    </div>
  );
}

export interface RowButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'>, RowContentProps {
  selected?: boolean;
  /** Opt-in: nothing registers with Assistant without it. */
  ai?: AiHint;
  ref?: Ref<HTMLButtonElement>;
}

/** The opt-in Assistant wiring of a row that acts: inert without `ai` or outside a hinted region. */
function useRowAi(ai: AiHint | undefined, rest: ButtonHTMLAttributes<HTMLButtonElement>, children: ReactNode, ref: Ref<HTMLButtonElement> | undefined) {
  const aiButton = useAiButton<HTMLButtonElement>({
    ai: ai ?? false,
    ariaLabel: rest['aria-label'],
    title: typeof rest.title === 'string' ? rest.title : undefined,
    children,
    disabled: !!rest.disabled,
    busy: rest['aria-busy'] === true,
    onFocus: rest.onFocus,
  });
  return { ref: useMergedRef(ref, aiButton.ref), props: aiButton.props };
}

/** A row that acts (opens, picks). */
export function RowButton({ leading, title, sub, trailing, chevron, titleId, subId, selected, className, type = 'button', ai, ref, ...rest }: RowButtonProps) {
  const rowAi = useRowAi(ai, rest, title, ref);
  return (
    <button
      ref={rowAi.ref}
      type={type}
      data-layer="row"
      data-unfold-slot=""
      data-ds-component="RowButton"
      className={cn(ROW, ACTS, selected && SELECTED, className)}
      {...rest}
      {...rowAi.props}
    >
      <RowContent {...{ leading, title, sub, trailing, chevron, titleId, subId }} />
    </button>
  );
}

export interface AddNewRowProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Classes for the plus disc (an anchor for a layer that unfolds out of it). */
  discClassName?: string;
  ai?: AiHint;
  ref?: Ref<HTMLButtonElement>;
}

/** The "Add new" row: 56px tall, an indigo-tinted plus disc and a P sm Medium label. */
export function AddNewRow({ className, discClassName, children, type = 'button', ai, ref, ...rest }: AddNewRowProps) {
  const rowAi = useRowAi(ai, rest, children, ref);
  return (
    <button
      ref={rowAi.ref}
      type={type}
      data-layer="row"
      data-unfold-slot=""
      data-ds-component="AddNewRow"
      className={cn(ROW, ACTS, 'h-14 p-2', className)}
      {...rest}
      {...rowAi.props}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--ds-bg-states-indigo-accent-default)] text-[var(--ds-text-indigo-tertiary)] transition-[background-color,transform] duration-150',
          'group-hover/row:bg-[var(--ds-bg-states-indigo-accent-hover)] group-active/row:scale-95',
          'group-disabled/row:bg-[var(--ds-bg-states-disabled-disabled)] group-disabled/row:text-[var(--ds-text-default-quaternary)]',
          discClassName
        )}
      >
        <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-4">
          <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      <span className="ds-text-p-sm min-w-0 truncate font-medium text-[var(--ds-text-default-primary)] group-disabled/row:text-[var(--ds-text-default-quaternary)]">{children}</span>
    </button>
  );
}

export interface IconDiscProps {
  icon: ReactNode;
  /** `gray` (a section) or `primary` (the indigo tint, for the thing a row creates or highlights). */
  tone?: 'gray' | 'primary';
  /** 40 is a row's avatar size; 32 for denser rows. */
  size?: 32 | 40;
  className?: string;
}

/**
 * A row's leading disc holding a section glyph, at the avatar's size. Marked `data-unfold-origin`:
 * the panel that unfolds out of the row starts from it.
 */
export function IconDisc({ icon, tone = 'gray', size = 40, className }: IconDiscProps) {
  return (
    <span
      aria-hidden="true"
      data-unfold-origin=""
      data-ds-component="IconDisc"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full transition-colors duration-150 [&_svg]:size-4',
        size === 40 ? 'size-10' : 'size-8',
        tone === 'gray'
          ? 'bg-[var(--ds-bg-states-gray-accent-default)] text-[var(--ds-text-default-secondary)]'
          : 'bg-[var(--ds-bg-states-indigo-accent-default)] text-[var(--ds-text-indigo-tertiary)]',
        className
      )}
    >
      {icon}
    </span>
  );
}
