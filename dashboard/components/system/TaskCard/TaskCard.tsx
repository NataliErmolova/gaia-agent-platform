'use client';

import { createContext, useContext, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBullhorn, faBullseyeArrow, faCalendarClock, faTag } from '@/components/system/icons';
import { faBookmark } from '@/components/system/icons';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { useAiButton } from '@/components/ui/aiShell';
import { AvatarGroup } from '../Avatar/Avatar';
import { Badge } from '../Badge/Badge';
import type { Tone } from '../vocabulary';
import { ScrollContainer } from '../ScrollContainer/ScrollContainer';

/*
  TaskCard: one task, as the Tasks app's list (its scrolling left column) and board show it. Built
  from the main branch's TaskCard (components/agents/tasks/TaskCard.tsx), presentational: the app
  passes the data and its own status control.

    [TSK-12] [CASE-4]                                        • unseen
    Campaign line
    Title
    Description, two lines at most
    ───────────────────────────────────────────────────────────
    [people]  [labels…]  [due]                 [priority] [status]
    ▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔ Overdue ▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔ (when it is)

  Responsive by its OWN width (a CSS container), never the screen's, and nothing in it ever scrolls
  sideways (main's card let its badge rows scroll):
    480px and wider   the bottom band on one line (content width)
    340–479px         two rows: people … due / labels … priority, status
    below 340px       two rows, the priority shrinks to its icon
  Labels give way first: the first label, then "+N", shortened with an ellipsis.
*/

export type TaskPriorityTone = 'urgent' | 'high' | 'medium' | 'low' | 'none';
export type TaskStatusTone = 'backlog' | 'todo' | 'progress' | 'review' | 'done' | 'cancelled';

export interface TaskPerson {
  name: string;
  src?: string | null;
}

export interface TaskCardProps {
  title: string;
  description?: string;
  /** The task's own code ("TSK-12"). */
  reference?: string;
  /** The case it came from, when it came from one. */
  caseReference?: string;
  /** The campaign a follow-up came from. */
  campaign?: string;
  /** Who raised it (a person or an agent): always the first face. */
  owner: TaskPerson;
  /** Who it's on. Groups are counted in as faces with their names. */
  assignees?: TaskPerson[];
  labels?: { name: string }[];
  /** The due day, as the app formats it ("Jul 26"). */
  due?: string;
  overdue?: boolean;
  priority?: { label: string; tone: TaskPriorityTone; icon?: IconDefinition };
  status: { label: string; tone: TaskStatusTone; icon?: IconDefinition };
  /** Replaces the status badge with the app's own control (its status menu). */
  statusSlot?: ReactNode;
  selected?: boolean;
  /** Put on the reader and not opened since. */
  unseen?: boolean;
  onSelect?: () => void;
  /** Force a layout instead of measuring the card (previews). */
  layout?: 'auto' | 'one-line' | 'two-rows' | 'compact';
  /** What unfolds under the badges (a group's members). */
  children?: ReactNode;
  ai?: AiHint;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

const PRIORITY_TONE: Record<TaskPriorityTone, Tone> = { urgent: 'danger', high: 'warning', medium: 'accent', low: 'neutral', none: 'neutral' };
const STATUS_TONE: Record<TaskStatusTone, Tone> = { backlog: 'neutral', todo: 'info', progress: 'accent', review: 'warning', done: 'success', cancelled: 'neutral' };

const glyph = (icon: IconDefinition) => <FontAwesomeIcon icon={icon} aria-hidden />;

export function TaskCard({
  title,
  description,
  reference,
  caseReference,
  campaign,
  owner,
  assignees = [],
  labels = [],
  due,
  overdue = false,
  priority,
  status,
  statusSlot,
  selected = false,
  unseen = false,
  onSelect,
  layout = 'auto',
  children,
  ai,
  className,
  ref,
}: TaskCardProps) {
  const aiBinding = useAiButton<HTMLDivElement>({ ai: ai ?? { label: title, effect: 'view' }, ariaLabel: title });
  const setRef = (node: HTMLDivElement | null) => {
    aiBinding.ref?.(node);
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as { current: HTMLDivElement | null }).current = node;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect?.();
    }
  };
  const inList = useContext(InTaskCardList);
  const people = [owner, ...assignees];
  const [firstLabel, ...moreLabels] = labels;
  return (
    // A div with a button role: the card holds controls of its own (the status menu), which HTML
    // forbids inside a <button>.
    <div
      ref={setRef}
      {...aiBinding.props}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      data-ds-component="TaskCard"
      className={cn(
        inList && 'shrink-0',
        'group relative flex w-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-4xl ds-ring bg-bg-solid-primary text-left [box-shadow:var(--sys-shadow-raised)] outline-none transition-[box-shadow] duration-150 dark:shadow-none',
        'hover:shadow-depth-4 focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]',
        selected && '![box-shadow:var(--ds-shadow-focus-primary)]',
        className
      )}
    >
      {unseen && <span role="status" aria-label="Not opened yet" title="Not opened yet" className="pointer-events-none absolute right-4 top-5 size-3 rounded-full border-2 border-bg-solid-primary bg-red-shades-base" />}

      {/* The card's content owns its 16px inset (and is the width the bottom band lays itself out by,
          .ds-task-card); the overdue strip under it runs edge to edge with no margin tricks. */}
      <div data-task-body="" data-task-layout={layout === 'auto' ? undefined : layout} className="ds-task-card flex min-w-0 flex-col gap-4 p-4">
        {(reference || caseReference) && (
          <div className="flex min-w-0 items-center gap-2 pr-5">
            {reference && (
              <Badge variant="card" tone="neutral" size="sm" iconLeft={glyph(faBullseyeArrow)} title={`Task ${reference}`} className="max-w-[45%]">
                {reference}
              </Badge>
            )}
            {caseReference && (
              <Badge variant="card" tone="neutral" size="sm" iconLeft={glyph(faBookmark)} title={`Case ${caseReference}`} className="max-w-[45%]">
                {caseReference}
              </Badge>
            )}
          </div>
        )}

        {campaign && (
          <span className="ds-text-p-xs flex min-w-0 items-center gap-1.5 text-text-tertiary">
            <FontAwesomeIcon icon={faBullhorn} aria-hidden className="size-3 shrink-0 text-purple-shades-base" />
            <span className="truncate">{campaign}</span>
          </span>
        )}

        <div className="flex min-w-0 flex-col gap-2 border-b border-stroke-secondary pb-4">
          <p className="ds-text-p-sm truncate font-medium text-text-primary">{title}</p>
          {description && <p className="ds-text-p-sm line-clamp-2 text-text-secondary">{description}</p>}
        </div>

        {/* The bottom band lays itself out by the card's width (tokens/semantic.css, .ds-task-band). */}
        <div className="ds-task-band">
          <div data-area="people" className="flex shrink-0 items-center">
            <AvatarGroup size="sm" max={3} members={people.map(p => ({ name: p.name, src: p.src ?? undefined }))} />
          </div>
          <div data-area="labels" className="flex min-w-0 items-center gap-1">
            {firstLabel && (
              <Badge variant="accent" tone="info" size="sm" iconLeft={glyph(faTag)} title={labels.map(l => l.name).join(', ')} className="min-w-0 shrink">
                {firstLabel.name}
              </Badge>
            )}
            {moreLabels.length > 0 && (
              <Badge variant="accent" tone="info" size="sm" title={moreLabels.map(l => l.name).join(', ')}>
                +{moreLabels.length}
              </Badge>
            )}
          </div>
          <div data-area="due" className="flex shrink-0 items-center justify-end">
            {due && (
              <Badge variant={overdue ? 'accent' : 'card'} tone={overdue ? 'danger' : 'neutral'} size="sm" iconLeft={glyph(faCalendarClock)} title={overdue ? `Overdue, was due ${due}` : `Due ${due}`}>
                {due}
              </Badge>
            )}
          </div>
          <div data-area="state" className="flex shrink-0 items-center justify-end gap-1">
            {priority && (
              <Badge data-task-chip="priority" variant="accent" tone={PRIORITY_TONE[priority.tone]} size="sm" iconLeft={priority.icon ? glyph(priority.icon) : undefined} title={`${priority.label} priority`}>
                {priority.label}
              </Badge>
            )}
            {statusSlot ?? (
              <Badge variant={status.tone === 'progress' || status.tone === 'review' ? 'solid' : 'accent'} tone={STATUS_TONE[status.tone]} size="sm" iconLeft={status.icon ? glyph(status.icon) : undefined}>
                {status.label}
              </Badge>
            )}
          </div>
        </div>

        {children}
      </div>

      {/* Overdue is a property of the task, not a status: a red strip across the card's foot. The
          due chip already says it to a screen reader. */}
      {overdue && (
        <div aria-hidden className="flex items-center justify-center bg-red-shades-base px-4 py-1">
          <span className="text-[11px] font-semibold leading-4 tracking-[0.2px] text-generic-white">Overdue</span>
        </div>
      )}
    </div>
  );
}

/** Set by TaskCardList: its cards keep their height in the scrolling column (no `[&>*]:shrink-0` from outside). */
const InTaskCardList = createContext(false);

/**
 * The Tasks app's left column: a list of TaskCards that scrolls edge to edge (no visible bar), the
 * cards' shadows never cut. Give it a height from its host.
 */
export function TaskCardList({ children, label = 'Tasks', className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <ScrollContainer surface="none" radius="none" padding="sm" gap="sm" className={className} role="region" aria-label={label}>
      <InTaskCardList.Provider value>{children}</InTaskCardList.Provider>
    </ScrollContainer>
  );
}
