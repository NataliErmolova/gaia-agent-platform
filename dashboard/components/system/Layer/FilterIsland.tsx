'use client';

import { useCallback, useId, useRef, useState, type ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { IconLookup } from '@fortawesome/fontawesome-svg-core';
import { faArrowDownArrowUp, faBarsFilter, faBookmark, faCalendarDays, faChevronDown, faEye, faEyeSlash, faLayerGroup, faXmark } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import { parseDateLocal } from '@/lib/helpers/convertDateFormat';
import type { AiHint } from '@/lib/ai';
import { Badge } from '../Badge/Badge';
import { Button, type ButtonProps, type Minimize } from '../Button/Button';
import { DateRangePicker, type DateRangePickerProps } from '../DatePicker/DatePicker';
import { SearchField, type SearchFieldProps } from '../Input/SearchField';
import { ActionMenu, type ActionMenuItem } from '../Menu/ActionMenu';
import { FloatingLayer } from '../Menu/FloatingLayer';
import { SlideSwap } from '../motion';
import { Island, Surface } from './Layer';

export interface FilterIslandChoices {
  items: readonly (Omit<ActionMenuItem, 'checked'> & { count?: number })[];
  value: string | null;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  ai?: AiHint;
}

export interface FilterIslandProps {
  label?: string;
  className?: string;
  /** Prefer above for the Board's floating controls at the foot of the page. */
  side?: 'top' | 'bottom';
  search?: Omit<SearchFieldProps, 'size' | 'collapsible' | 'defaultExpanded' | 'keepExpandedOnPointerDown' | 'className'>;
  filters?: {
    count?: number;
    disabled?: boolean;
    ai?: AiHint;
  } & ({ content: ReactNode } | { onOpen: () => void; open: boolean; controls?: string });
  savedFilter?: FilterIslandChoices & { changed?: boolean };
  dateRange?: Omit<DateRangePickerProps, 'months' | 'className'> & {
    /** Optional summary such as “Last 7 days”; otherwise show the selected dates. */
    summary?: string;
    disabled?: boolean;
  };
  sort?: FilterIslandChoices;
  groupBy?: FilterIslandChoices;
  /** Labelled controls show only their icon: `phone` (default) below 768px, `always`, `never`. */
  minimize?: Minimize;
  hideEmpty?: { checked: boolean; onCheckedChange: (checked: boolean) => void; disabled?: boolean; ai?: AiHint };
}

const glyph = (icon: IconLookup) => <FontAwesomeIcon icon={icon} aria-hidden />;
const panelWidth = 'min(24rem, calc(100vw - 2rem))';
const formatDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

function rangeSummary({ start, end }: DateRangePickerProps['value']) {
  const day = (value: string | undefined) => {
    const parsed = value ? parseDateLocal(value.slice(0, 10)) : null;
    return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
  };
  const from = day(start);
  const to = day(end);
  if (from && to) return start?.slice(0, 10) === end?.slice(0, 10) ? formatDay.format(from) : `${formatDay.format(from)} – ${formatDay.format(to)}`;
  if (from) return `From ${formatDay.format(from)}`;
  if (to) return `Through ${formatDay.format(to)}`;
  return 'Date';
}

/** Optional filtering controls for one list or board. Layout switches and app actions stay outside. */
export function FilterIsland({ label = 'Filter options', className, side = 'bottom', minimize = 'phone', search, filters, savedFilter, dateRange, sort, groupBy, hideEmpty }: FilterIslandProps) {
  const root = useRef<HTMLDivElement>(null);
  const keepSearchOpen = useCallback((target: Node) => {
    if (root.current?.contains(target)) return true;
    // A menu or picker is portalled, but its trigger still points at it through aria-controls.
    return [...(root.current?.querySelectorAll('[aria-controls][aria-expanded="true"]') ?? [])].some(trigger => {
      const id = trigger.getAttribute('aria-controls');
      const panel = id && document.getElementById(id);
      return Boolean(panel && (panel.closest('[data-portal-dropdown], [data-widgera-nested-modal]') ?? panel).contains(target));
    });
  }, []);

  if (!search && !filters && !savedFilter && !dateRange && !sort && !groupBy && !hideEmpty) return null;
  const activeCount = filters?.count ?? 0;
  const filterButton: ButtonProps = {
    intent: activeCount > 0 ? 'accentPrimary' : 'white',
    shape: 'pill',
    size: 'sm',
    icon: glyph(faBarsFilter),
    'aria-label': activeCount > 0 ? `Filters, ${activeCount} active` : 'Filters',
    disabled: filters?.disabled,
    ai: filters?.ai ?? { effect: 'view' },
  };
  const filterBadge = activeCount > 0 && (
    <Badge aria-hidden variant="solid" tone="accent" size="xs" className="pointer-events-none absolute -end-1 -top-1">
      {activeCount > 99 ? '99+' : activeCount}
    </Badge>
  );
  const { summary, disabled: dateDisabled, ...datePicker } = dateRange ?? {};
  const dateActive = !!(dateRange?.value.start || dateRange?.value.end);
  const dateLabel = dateRange && (summary ?? rangeSummary(dateRange.value));

  return (
    <Island ref={root} role="group" aria-label={label} data-ds-component="FilterIsland" size="auto" pad="xs" className={cn('min-w-0 max-w-full', className)}>
      {search && <SearchField {...search} size="sm" collapsible keepExpandedOnPointerDown={keepSearchOpen} className="max-w-full" />}
      {filters && (
        <span className="relative inline-flex shrink-0">
          {'content' in filters ? (
            <FilterPanel title="Filters" side={side} trigger={filterButton}>{filters.content}</FilterPanel>
          ) : (
            <Button {...filterButton} aria-haspopup="dialog" aria-expanded={filters.open} aria-controls={filters.controls} onClick={filters.onOpen} />
          )}
          {filterBadge}
        </span>
      )}
      {savedFilter && <ChoiceControl label="Saved filter" icon={faBookmark} config={savedFilter} side={side} changed={savedFilter.changed} minimize={minimize} />}
      {dateRange && (
        <FilterPanel title="Date range" side={side} trigger={{
          intent: dateActive ? 'accentPrimary' : 'white',
          shape: 'pill', size: 'sm', iconLeft: glyph(faCalendarDays), disabled: dateDisabled,
          'aria-label': dateActive ? `Date range: ${dateLabel}` : 'Date range',
          ai: { effect: 'view' }, children: dateLabel, minimize,
        }}>
          <DateRangePicker {...datePicker} value={dateRange.value} onChange={dateRange.onChange} months={1} />
        </FilterPanel>
      )}
      {sort && <ChoiceControl label="Sort" icon={faArrowDownArrowUp} config={sort} side={side} iconOnly />}
      {groupBy && <ChoiceControl label="Group by" icon={faLayerGroup} config={groupBy} side={side} minimize={minimize} />}
      {hideEmpty && (
        <Button intent={hideEmpty.checked ? 'accentPrimary' : 'white'} shape="pill" size="sm" iconLeft={glyph(hideEmpty.checked ? faEyeSlash : faEye)}
          aria-label="Hide empty columns" aria-pressed={hideEmpty.checked} disabled={hideEmpty.disabled}
          onClick={() => hideEmpty.onCheckedChange(!hideEmpty.checked)} ai={hideEmpty.ai ?? { effect: 'view' }} minimize={minimize}>
          Hide empty
        </Button>
      )}
    </Island>
  );
}

function ChoiceControl({ label, icon, config, side, iconOnly, changed, minimize = 'never' }: { label: string; icon: IconLookup; config: FilterIslandChoices; side: 'top' | 'bottom'; iconOnly?: boolean; changed?: boolean; minimize?: Minimize }) {
  const selected = config.items.find(item => item.value === config.value);
  const accessibleLabel = selected ? `${label}: ${selected.label}${changed ? ' (changed)' : ''}` : label;
  return (
    <ActionMenu ariaLabel={label} side={side} boundary="viewport" searchable="auto" onSelect={config.onValueChange}
      items={config.items.map(({ count, ...item }) => ({
        ...item,
        description: count === undefined ? item.description : [item.description, `${count} results`].filter(Boolean).join(' · '),
        checked: item.value === config.value,
        ai: item.ai ?? { effect: 'view' },
      }))}
      trigger={(toggle, open, props) => (
        <Button {...props} intent={open ? 'accentPrimary' : 'white'} shape="pill" size="sm" aria-label={accessibleLabel} title={accessibleLabel}
          icon={iconOnly ? glyph(icon) : undefined} iconLeft={iconOnly ? undefined : (
            // The "changed" dot rides on the icon, so it stays when the label is minimized away.
            <span className="relative flex">
              {glyph(selected?.icon ?? icon)}
              {changed && <span aria-hidden className="absolute -end-1 -top-1 size-2 rounded-full bg-primary-shades-base ring-2 ring-bg-solid-primary" />}
            </span>
          )}
          iconRight={iconOnly ? undefined : <FontAwesomeIcon icon={faChevronDown} aria-hidden className={cn('!size-3 motion-safe:transition-transform', open && 'rotate-180')} />}
          disabled={config.disabled} onClick={toggle} ai={config.ai ?? { effect: 'view' }} minimize={iconOnly ? 'never' : minimize}>
          {iconOnly ? undefined : (
            <>
              <SlideSwap id={selected?.value ?? ''} direction="forward"><span className="max-w-36 truncate">{selected?.label ?? label}</span></SlideSwap>
            </>
          )}
        </Button>
      )} />
  );
}

function FilterPanel({ title, side, trigger, children }: { title: string; side: 'top' | 'bottom'; trigger: ButtonProps; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);
  const focusClose = useCallback(() => closeButton.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <Button {...trigger} ref={anchor} aria-haspopup="dialog" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} />
      <FloatingLayer open={open} onClose={close} onReady={focusClose} anchorRef={anchor} width={panelWidth} boundary="viewport" side={side} role="dialog" ariaLabel={title}>
        <Surface level="card" id={panelId} className="flex min-h-0 flex-col overflow-hidden p-1" data-ds-scroll-root>
          <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
            <h3 className="ds-text-p-md font-semibold text-text-primary">{title}</h3>
            <Button ref={closeButton} shape="pill" size="sm" intent="white" icon={glyph(faXmark)} aria-label={`Close ${title.toLowerCase()}`}
              ai={{ effect: 'view' }} onClick={() => { close(); anchor.current?.focus({ preventScroll: true }); }} />
          </div>
          <div data-popover-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">{children}</div>
        </Surface>
      </FloatingLayer>
    </>
  );
}
