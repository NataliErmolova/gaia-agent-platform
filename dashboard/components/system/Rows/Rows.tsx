'use client';

import { useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { useAiButton } from '@/components/ui/aiShell';
import { Button } from '../Button/Button';
import { Help } from '../Help/Help';
import { SURFACE_CLASS } from '../foundations/surface';
import { deprecated } from '../vocabulary';
import { FieldList } from './FieldRow';

/*
  Rows: the lines that make up most panels. One row system:

    FieldList + FieldRow    facts and settings in a card: display, editable (pen), setting (a control),
                            toggle (on/off), key-value (dense). FieldGroup is the `well` FieldList with
                            a heading. Replaces SettingRow, billing Row, admin InfoRow, connectors rows,
                            PropertyRow, InlineField, app SwitchRows.
    RowList + ListRow       one line per thing in a list: leading face/disc, title, description, meta,
                            trailing. Replaces inbox/ticket/dense rows, MemberRow x3, connection/key
                            rows, audit rows.
    Row / RowButton         a standalone raised row card that shows or opens one thing (Row.tsx), with
                            AddNewRow and the IconDisc it leads with.
    KeyValue, GroupLabel    a read-only fact without a container; a group's heading.
    NotificationItem        a ListRow for one notification (unread, actions).
    Timeline                what happened, in order, on a line (audit, revisions, device events).

  All of them lay out by their container's width (tokens/semantic.css), never the screen's:
  a narrow group stacks label over value, a narrow list moves meta under the subtitle.
*/

/* ─────────────────────────────── FieldGroup / FieldRow ─────────────────────────────── */

/**
 * A titled block of facts or settings.
 * - `well` (default): a FieldList `variant="well"` (the darker well, each row white and `split` on it)
 *   under a small heading.
 * - `form` (added for the Campaigns rebuild, 2026-12-02): a section of a form — a sentence-case heading
 *   (the GroupLabel look) over one container one layer lighter than what it sits on, holding the
 *   section's fields (inputs, selects, tabs, a toggle row, a line of text) 8px apart.
 *   `titlePlacement="inside"` puts the heading in the container's first row (with `help` as a (?) beside
 *   it and `action`, e.g. the section's on/off switch, at the row's end): for panels of settings.
 */
export function FieldGroup({ title, action, help, titlePlacement = 'above', children, className, variant = 'well' }: {
  title?: ReactNode;
  action?: ReactNode;
  /** What the section does, behind a (?) next to its title (form variant). */
  help?: ReactNode;
  /** Form variant: the heading over the container (default) or in its first row. */
  titlePlacement?: 'above' | 'inside';
  children: ReactNode;
  className?: string;
  variant?: 'well' | 'form';
}) {
  if (variant === 'form') {
    const helpButton = help ? <Help topic={typeof title === 'string' ? title : undefined} as="tooltip">{help}</Help> : null;
    if (titlePlacement === 'inside')
      return (
        <section data-ds-component="FieldGroup" data-variant="form" data-title="inside" className={cn('ds-field-group min-w-0', className)}>
          <div className="relative flex min-w-0 flex-col gap-2 rounded-[var(--app-body-radius,32px)] bg-bg-solid-primary p-2 ds-ring [box-shadow:var(--sys-shadow-card)]">
            {(title || action) && (
              <div className="flex min-h-10 min-w-0 items-center gap-1.5 pl-3 pr-1">
                {title && <h4 className="ds-text-p-sm truncate font-semibold text-[var(--ds-text-default-primary)]">{title}</h4>}
                {helpButton}
                <span className="flex-1" />
                {action}
              </div>
            )}
            {children}
          </div>
        </section>
      );
    return (
      <section data-ds-component="FieldGroup" data-variant="form" className={cn('ds-field-group flex min-w-0 flex-col gap-2', className)}>
        {(title || action) && (
          <div className="flex min-w-0 items-center gap-2 pl-2">
            {title && <h4 className="ds-text-p-sm truncate font-semibold text-[var(--ds-text-default-primary)]">{title}</h4>}
            {helpButton}
            <span className="flex-1" />
            {action}
          </div>
        )}
        <div className="relative flex min-w-0 flex-col gap-2 rounded-[var(--app-body-radius,32px)] bg-bg-solid-primary p-2 ds-ring [box-shadow:var(--sys-shadow-card)]">{children}</div>
      </section>
    );
  }
  return (
    <div data-ds-component="FieldGroup" className={cn('ds-field-group flex min-w-0 flex-col gap-2', className)}>
      {(title || action) && (
        <div className="flex min-w-0 items-center gap-2 px-1">
          {title && <span className="ds-text-p-xs flex-1 truncate font-semibold text-text-tertiary">{title}</span>}
          {action}
        </div>
      )}
      <FieldList variant="well">{children}</FieldList>
    </div>
  );
}

export { FieldRow, FieldList, FieldAction, FieldRowLayoutContext, FieldListContext } from './FieldRow';
export type { FieldRowProps, FieldRowKind, FieldRowLayout, FieldListProps, FieldListVariant, FieldListContextValue, FieldActionProps } from './FieldRow';
export { Row, RowButton, AddNewRow, IconDisc } from './Row';
export type { RowProps, RowButtonProps, RowContentProps, AddNewRowProps, IconDiscProps } from './Row';
export { KeyValue } from './KeyValue';
export type { KeyValueProps } from './KeyValue';
export { GroupLabel } from './GroupLabel';
export type { GroupLabelProps } from './GroupLabel';

/* ─────────────────────────────── RowList / ListRow ─────────────────────────────── */

export interface ListRowProps {
  /** An Avatar, a TitleDisc or an icon. */
  leading?: ReactNode;
  title: ReactNode;
  /** The quieter line under the title. */
  description?: ReactNode;
  /** @deprecated Use `description`. */
  subtitle?: ReactNode;
  /** Small facts (badges, a channel, a count): beside the title when wide, under it when narrow. */
  meta?: ReactNode;
  /** Time, a badge, a chevron or one action. */
  trailing?: ReactNode;
  density?: 'comfortable' | 'compact';
  /** `inset` (12px corners) for rows a few px inside a small container; `nested` (16px) for rows 8px inside a 24px container (an editor column), so the corners stay concentric. */
  radius?: 'default' | 'inset' | 'nested';
  selected?: boolean;
  /** Something new on it: the title goes bold and a dot shows. */
  attention?: boolean;
  /** Muted (archived, disabled). */
  quiet?: boolean;
  onSelect?: () => void;
  /** Lines the description may take. Default 1. */
  descriptionLines?: 1 | 2;
  /** @deprecated Use `descriptionLines`. */
  subtitleLines?: 1 | 2;
  ai?: AiHint;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export function ListRow({ leading, title, description, subtitle, meta, trailing, density = 'comfortable', radius = 'default', selected = false, attention = false, quiet = false, onSelect, descriptionLines, subtitleLines, ai, className, ref }: ListRowProps) {
  if (subtitle !== undefined) deprecated('ListRow', 'subtitle', 'description');
  if (subtitleLines !== undefined) deprecated('ListRow', 'subtitleLines', 'descriptionLines');
  const line = description ?? subtitle;
  const lines = descriptionLines ?? subtitleLines ?? 1;
  const interactive = !!onSelect;
  const binding = useAiButton<HTMLDivElement>({ ai: interactive ? (ai ?? { effect: 'view' }) : false, ariaLabel: typeof title === 'string' ? title : undefined });
  const setRef = (node: HTMLDivElement | null) => {
    binding.ref?.(node);
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as { current: HTMLDivElement | null }).current = node;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!interactive || event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect?.();
    }
  };
  return (
    <div
      ref={setRef}
      {...(interactive ? binding.props : {})}
      role={interactive ? 'button' : 'listitem'}
      tabIndex={interactive ? 0 : undefined}
      aria-pressed={interactive ? selected : undefined}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      data-ds-component="ListRow"
      data-density={density}
      className={cn(
        'ds-list-row relative min-w-0 text-left outline-none transition-[background-color,box-shadow] duration-150',
        SURFACE_CLASS.row,
        density === 'compact' ? 'px-3 py-2' : 'px-3 py-3',
        radius === 'inset' && 'rounded-[var(--ds-radius-2xl)]',
        radius === 'nested' && 'rounded-[var(--ds-radius-5xl)]',
        interactive && 'cursor-pointer hover:bg-[var(--ds-bg-states-gray-accent-default)] focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]',
        selected && '![box-shadow:var(--ds-shadow-focus-primary)]',
        quiet && 'opacity-60',
        className
      )}
    >
      {leading && <div data-row-part="leading" className="flex shrink-0 items-center">{leading}</div>}
      <div data-row-part="body" className="flex min-w-0 flex-col">
        <span className={cn('ds-text-p-sm truncate text-text-primary', attention ? 'font-semibold' : 'font-medium')}>{title}</span>
        {line && <span className={cn('ds-text-p-xs text-text-secondary', lines === 2 ? 'line-clamp-2' : 'truncate')}>{line}</span>}
      </div>
      {meta && <div data-row-part="meta" className="flex min-w-0 flex-wrap items-center gap-1">{meta}</div>}
      {(trailing || attention) && (
        <div data-row-part="trailing" className="flex shrink-0 items-center gap-2">
          {trailing}
          {attention && <span role="status" aria-label="New" className="size-2.5 shrink-0 rounded-full bg-primary-shades-base" />}
        </div>
      )}
    </div>
  );
}

export interface RowListGroup {
  key: string;
  title?: ReactNode;
  rows: ReactNode;
}

/** Rows on the darker layer, 4px apart, optionally in titled groups (Today, Earlier). */
export function RowList({ children, groups, label, className }: { children?: ReactNode; groups?: RowListGroup[]; label?: string; className?: string }) {
  return (
    <div role="list" aria-label={label} data-ds-component="RowList" className={cn('ds-row-list flex min-w-0 flex-col gap-1 rounded-3xl bg-bg-solid-base p-1', className)}>
      {groups
        ? groups.map(g => (
            <div key={g.key} role="presentation" className="flex min-w-0 flex-col gap-1">
              {g.title && <div className="ds-text-p-xs px-3 pb-0.5 pt-2 font-semibold text-text-tertiary">{g.title}</div>}
              {g.rows}
            </div>
          ))
        : children}
    </div>
  );
}

/* ─────────────────────────────── NotificationItem ─────────────────────────────── */

export interface NotificationItemProps {
  leading: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  time: ReactNode;
  unread?: boolean;
  /** Up to two buttons (Open, Accept). Shown under the body. */
  actions?: ReactNode;
  onOpen?: () => void;
  onDismiss?: () => void;
}

/** One notification: who/what, the message in two lines, when; unread is a dot and a bold title. */
export function NotificationItem({ leading, title, body, time, unread = false, actions, onOpen, onDismiss }: NotificationItemProps) {
  return (
    <div className="group relative min-w-0">
      <ListRow
        leading={leading}
        title={title}
        description={body}
        descriptionLines={2}
        attention={unread}
        trailing={<span className="ds-text-p-xs whitespace-nowrap text-text-tertiary">{time}</span>}
        onSelect={onOpen}
        className={cn(actions && 'pb-12')}
      />
      {actions && <div className="absolute bottom-3 left-[60px] flex gap-1.5">{actions}</div>}
      {onDismiss && (
        <Button
          intent="white"
          shape="pill"
          size="sm"
          aria-label="Dismiss"
          ai={{ label: 'Dismiss', effect: 'view' }}
          onClick={onDismiss}
          className="absolute -right-1 -top-1 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden"
          iconSize={12}
          icon={
            <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          }
        />
      )}
    </div>
  );
}

/* ─────────────────────────────── Timeline ─────────────────────────────── */

export type TimelineTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
const DOT: Record<TimelineTone, string> = {
  neutral: 'bg-bg-solid-primary text-text-tertiary',
  primary: 'bg-primary-fill-quaternary text-primary-shades-base',
  success: 'bg-[var(--ds-bg-states-success-accent-default)] text-[var(--ds-text-success-secondary)]',
  warning: 'bg-[var(--ds-bg-states-warning-accent-default)] text-[var(--ds-text-warning-secondary)]',
  danger: 'bg-[var(--ds-bg-states-error-accent-default)] text-[var(--ds-text-error-secondary)]',
};

export interface TimelineItem {
  key: string;
  icon?: ReactNode;
  tone?: TimelineTone;
  /** "Alex changed the status to Done". */
  title: ReactNode;
  /** Detail: the old and new value, a quote, a diff. */
  body?: ReactNode;
  time: ReactNode;
  /** Opens the full record (a revision, an event). */
  onOpen?: () => void;
}

export interface TimelineGroup {
  key: string;
  /** The day ("Today", "Nov 12"). */
  title: ReactNode;
  items: TimelineItem[];
}

/** What happened, newest first, on a line: an audit log, revisions, device events, a task's history. */
export function Timeline({ groups, label = 'Activity', loadMore }: { groups: TimelineGroup[]; label?: string; loadMore?: ReactNode }) {
  return (
    <section data-ds-component="Timeline" aria-label={label} className="flex min-w-0 flex-col gap-4">
      {groups.map(g => (
        <div key={g.key} className="flex min-w-0 flex-col gap-1">
          <div className="ds-text-p-xs px-1 pb-1 font-semibold text-text-tertiary">{g.title}</div>
          <ol className="relative flex min-w-0 flex-col">
            {g.items.map((it, i) => (
              <TimelineEntry key={it.key} item={it} last={i === g.items.length - 1} />
            ))}
          </ol>
        </div>
      ))}
      {loadMore}
    </section>
  );
}

function TimelineEntry({ item, last }: { item: TimelineItem; last: boolean }) {
  const [hover, setHover] = useState(false);
  const open = item.onOpen;
  const content = (
    <div className={cn('flex min-w-0 flex-1 flex-col gap-1 rounded-2xl px-3 py-2 text-left transition-colors', open && 'cursor-pointer', hover && open && 'bg-[var(--ds-bg-states-gray-accent-default)]')}>
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="ds-text-p-sm min-w-0 flex-1 text-text-primary">{item.title}</span>
        <span className="ds-text-p-xs shrink-0 whitespace-nowrap text-text-tertiary">{item.time}</span>
      </div>
      {item.body && <div className="ds-text-p-xs min-w-0 break-words text-text-secondary">{item.body}</div>}
    </div>
  );
  return (
    <li className="relative flex min-w-0 gap-1" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
      <div className="relative flex w-8 shrink-0 justify-center pt-1.5">
        {!last && <span aria-hidden className="absolute bottom-0 top-8 w-px bg-stroke-secondary" />}
        <span className={cn('relative z-[1] flex size-6 items-center justify-center rounded-full ds-ring [box-shadow:var(--sys-shadow-card)] dark:shadow-none [&_svg]:size-3', DOT[item.tone ?? 'neutral'])}>
          {item.icon ?? <span className="size-1.5 rounded-full bg-current" />}
        </span>
      </div>
      {open ? (
        <button type="button" onClick={open} className="flex min-w-0 flex-1 rounded-2xl outline-none focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]">
          {content}
        </button>
      ) : (
        content
      )}
    </li>
  );
}
