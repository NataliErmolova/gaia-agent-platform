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
export type TaskPriorityTone = 'urgent' | 'high' | 'medium' | 'low' | 'none';
export type TaskStatusTone = 'backlog' | 'todo' | 'progress' | 'review' | 'done' | 'cancelled';
export interface TaskPerson {
    name: string;
    src?: string | null;
}
export interface TaskCardProps {
    title: string;
    description?: string;
    reference?: string;
    caseReference?: string;
    campaign?: string;
    owner: TaskPerson;
    assignees?: TaskPerson[];
    labels?: {
        name: string;
    }[];
    due?: string;
    overdue?: boolean;
    priority?: {
        label: string;
        tone: TaskPriorityTone;
        icon?: IconDefinition;
    };
    status: {
        label: string;
        tone: TaskStatusTone;
        icon?: IconDefinition;
    };
    statusSlot?: ReactNode;
    selected?: boolean;
    unseen?: boolean;
    onSelect?: () => void;
    layout?: 'auto' | 'one-line' | 'two-rows' | 'compact';
    children?: ReactNode;
    ai?: AiHint;
    className?: string;
    ref?: Ref<HTMLDivElement>;
}
const PRIORITY_TONE: Record<TaskPriorityTone, Tone> = { urgent: 'danger', high: 'warning', medium: 'accent', low: 'neutral', none: 'neutral' };
const STATUS_TONE: Record<TaskStatusTone, Tone> = { backlog: 'neutral', todo: 'info', progress: 'accent', review: 'warning', done: 'success', cancelled: 'neutral' };
const glyph = (icon: IconDefinition) => <FontAwesomeIcon icon={icon} aria-hidden/>;
export function TaskCard({ title, description, reference, caseReference, campaign, owner, assignees = [], labels = [], due, overdue = false, priority, status, statusSlot, selected = false, unseen = false, onSelect, layout = 'auto', children, ai, className, ref, }: TaskCardProps) {
    const aiBinding = useAiButton<HTMLDivElement>({ ai: ai ?? { label: title, effect: 'view' }, ariaLabel: title });
    const setRef = (node: HTMLDivElement | null) => {
        aiBinding.ref?.(node);
        if (typeof ref === 'function')
            ref(node);
        else if (ref)
            (ref as {
                current: HTMLDivElement | null;
            }).current = node;
    };
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.target !== event.currentTarget)
            return;
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect?.();
        }
    };
    const inList = useContext(InTaskCardList);
    const people = [owner, ...assignees];
    const [firstLabel, ...moreLabels] = labels;
    return (<div ref={setRef} {...aiBinding.props} role="button" tabIndex={0} aria-pressed={selected} onClick={onSelect} onKeyDown={onKeyDown} data-ds-component="TaskCard" className={cn(inList && 'shrink-0', 'group relative flex w-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-4xl ds-ring bg-bg-solid-primary text-left [box-shadow:var(--sys-shadow-raised)] outline-none transition-[box-shadow] duration-150 dark:shadow-none', 'hover:shadow-depth-4 focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]', selected && '![box-shadow:var(--ds-shadow-focus-primary)]', className)}>
      {unseen && <span role="status" aria-label="Not opened yet" title="Not opened yet" className="pointer-events-none absolute right-4 top-5 size-3 rounded-full border-2 border-bg-solid-primary bg-red-shades-base"/>}

      
      <div data-task-body="" data-task-layout={layout === 'auto' ? undefined : layout} className="ds-task-card flex min-w-0 flex-col gap-4 p-4">
        {(reference || caseReference) && (<div className="flex min-w-0 items-center gap-2 pr-5">
            {reference && (<Badge variant="card" tone="neutral" size="sm" iconLeft={glyph(faBullseyeArrow)} title={`Task ${reference}`} className="max-w-[45%]">
                {reference}
              </Badge>)}
            {caseReference && (<Badge variant="card" tone="neutral" size="sm" iconLeft={glyph(faBookmark)} title={`Case ${caseReference}`} className="max-w-[45%]">
                {caseReference}
              </Badge>)}
          </div>)}

        {campaign && (<span className="ds-text-p-xs flex min-w-0 items-center gap-1.5 text-text-tertiary">
            <FontAwesomeIcon icon={faBullhorn} aria-hidden className="size-3 shrink-0 text-purple-shades-base"/>
            <span className="truncate">{campaign}</span>
          </span>)}

        <div className="flex min-w-0 flex-col gap-2 border-b border-stroke-secondary pb-4">
          <p className="ds-text-p-sm truncate font-medium text-text-primary">{title}</p>
          {description && <p className="ds-text-p-sm line-clamp-2 text-text-secondary">{description}</p>}
        </div>

        
        <div className="ds-task-band">
          <div data-area="people" className="flex shrink-0 items-center">
            <AvatarGroup size="sm" max={3} members={people.map(p => ({ name: p.name, src: p.src ?? undefined }))}/>
          </div>
          <div data-area="labels" className="flex min-w-0 items-center gap-1">
            {firstLabel && (<Badge variant="accent" tone="info" size="sm" iconLeft={glyph(faTag)} title={labels.map(l => l.name).join(', ')} className="min-w-0 shrink">
                {firstLabel.name}
              </Badge>)}
            {moreLabels.length > 0 && (<Badge variant="accent" tone="info" size="sm" title={moreLabels.map(l => l.name).join(', ')}>
                +{moreLabels.length}
              </Badge>)}
          </div>
          <div data-area="due" className="flex shrink-0 items-center justify-end">
            {due && (<Badge variant={overdue ? 'accent' : 'card'} tone={overdue ? 'danger' : 'neutral'} size="sm" iconLeft={glyph(faCalendarClock)} title={overdue ? `Overdue, was due ${due}` : `Due ${due}`}>
                {due}
              </Badge>)}
          </div>
          <div data-area="state" className="flex shrink-0 items-center justify-end gap-1">
            {priority && (<Badge data-task-chip="priority" variant="accent" tone={PRIORITY_TONE[priority.tone]} size="sm" iconLeft={priority.icon ? glyph(priority.icon) : undefined} title={`${priority.label} priority`}>
                {priority.label}
              </Badge>)}
            {statusSlot ?? (<Badge variant={status.tone === 'progress' || status.tone === 'review' ? 'solid' : 'accent'} tone={STATUS_TONE[status.tone]} size="sm" iconLeft={status.icon ? glyph(status.icon) : undefined}>
                {status.label}
              </Badge>)}
          </div>
        </div>

        {children}
      </div>

      
      {overdue && (<div aria-hidden className="flex items-center justify-center bg-red-shades-base px-4 py-1">
          <span className="text-[11px] font-semibold leading-4 tracking-[0.2px] text-generic-white">Overdue</span>
        </div>)}
    </div>);
}
const InTaskCardList = createContext(false);
export function TaskCardList({ children, label = 'Tasks', className }: {
    children: ReactNode;
    label?: string;
    className?: string;
}) {
    return (<ScrollContainer surface="none" radius="none" padding="sm" gap="sm" className={className} role="region" aria-label={label}>
      <InTaskCardList.Provider value>{children}</InTaskCardList.Provider>
    </ScrollContainer>);
}
