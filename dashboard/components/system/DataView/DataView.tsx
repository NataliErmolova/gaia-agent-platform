'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Island } from '../Layer/Layer';
import { Presence } from '../motion';
import { Pagination } from '../Navigation/Navigation';
import { StateBlock, type StateKind } from '../States/States';

/*
  DataView: the directory page (admin users, spaces, retention, audit, apps, billing; any list of
  records with search, filters, a table or rows, pages and bulk actions). Main assembles it by hand
  7–9 times.

    [toolbar: FilterIsland, view, actions]                   (the app's toolbar islands)
    [summary line: "128 members · 3 filters"]
    [content: RowTable / RowList / grid]  or a StateBlock
    [Pagination]
    (SelectionDock floats over the foot while rows are selected)

  On phones the SelectionDock takes the bottom bar's place (it floats at the same spot).
*/

export interface DataViewProps {
  /** Above the content: usually the FilterIsland and a ViewIsland (in-window toolbars put them in the AppToolbar instead). */
  toolbar?: ReactNode;
  /** "128 members", the applied filters tray. */
  summary?: ReactNode;
  /** What the view is in: shows the matching StateBlock in place of the content. */
  state?: 'ready' | StateKind;
  /** The empty state's words and next step (kind `empty`). */
  empty?: { title?: ReactNode; description?: ReactNode; action?: ReactNode; icon?: ReactNode };
  /** No results: the way out (Clear filters). */
  noResultsAction?: ReactNode;
  onRetry?: () => void;
  pagination?: { page: number; pageCount: number; onPageChange: (page: number) => void };
  selection?: SelectionDockProps;
  children: ReactNode;
  className?: string;
}

export function DataView({ toolbar, summary, state = 'ready', empty, noResultsAction, onRetry, pagination, selection, children, className }: DataViewProps) {
  return (
    <div data-ds-component="DataView" className={cn('relative flex min-w-0 flex-col gap-3', className)}>
      {toolbar && <div className="flex min-w-0 flex-wrap items-center gap-2">{toolbar}</div>}
      {summary && <div className="ds-text-p-sm flex min-w-0 flex-wrap items-center gap-2 px-1 text-text-secondary">{summary}</div>}
      {state === 'ready' ? (
        children
      ) : (
        <StateBlock
          kind={state}
          size="card"
          icon={state === 'empty' ? empty?.icon : undefined}
          title={state === 'empty' ? empty?.title : undefined}
          description={state === 'empty' ? empty?.description : undefined}
          action={state === 'empty' ? empty?.action : state === 'no-results' ? noResultsAction : undefined}
          onRetry={onRetry}
        />
      )}
      {pagination && state === 'ready' && pagination.pageCount > 1 && (
        <div className="flex justify-center pt-1">
          <Pagination page={pagination.page} pageCount={pagination.pageCount} onPageChange={pagination.onPageChange} />
        </div>
      )}
      {selection && <SelectionDock {...selection} />}
    </div>
  );
}

export interface SelectionDockProps {
  count: number;
  /** Bulk actions (Buttons with icons: they minimize to icons on phones). */
  actions: ReactNode;
  onClear: () => void;
  /** Select every row across pages. */
  onSelectAll?: () => void;
  total?: number;
  noun?: [singular: string, plural: string];
  /** `float` (default): sticky at the foot of the scroll area. */
  position?: 'float' | 'inline';
}

/** Bulk actions for the selected rows, on an island at the foot. Hidden when nothing is selected. */
export function SelectionDock({ count, actions, onClear, onSelectAll, total, noun = ['item', 'items'], position = 'float' }: SelectionDockProps) {
  return (
    <Presence show={count > 0} preset="pop" side="bottom" className={cn('pointer-events-none z-20 flex justify-center', position === 'float' && 'sticky bottom-[calc(12px+var(--app-bottom-bar,0px))]')}>
      <Island role="toolbar" aria-label="Selected" data-ds-component="SelectionDock" size="auto" gap="sm" className="pointer-events-auto min-w-0 max-w-full">
        <Button
          intent="white"
          shape="pill"
          size="sm"
          aria-label="Clear selection"
          ai={{ label: 'Clear selection', effect: 'view' }}
          onClick={onClear}
          iconSize={12}
          icon={
            <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          }
        />
        <span className="ds-text-p-sm shrink-0 whitespace-nowrap px-1 font-semibold tabular-nums text-text-primary">
          {count} <span className="max-[420px]:sr-only">{count === 1 ? noun[0] : noun[1]}</span>
        </span>
        {onSelectAll && total != null && count < total && (
          <Button intent="link" size="sm" className="max-[520px]:hidden" ai={{ label: `Select all ${total}`, effect: 'view' }} onClick={onSelectAll}>
            Select all {total}
          </Button>
        )}
        <div className="flex min-w-0 items-center gap-1.5">{actions}</div>
      </Island>
    </Presence>
  );
}
