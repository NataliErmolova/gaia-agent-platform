'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { booleanValue, useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { IconLookup } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faChevronLeft, faChevronRight, faMagnifyingGlass, faXmark } from '@/components/system/icons';
import { useAppBackground } from '@/lib/hooks/useAppBackground';
import { cn } from '@/lib/utils/tailwindMerge';
import Popover, { type PopoverBoundary } from './FloatingLayer';
import type { FloatingAlign, FloatingSide } from '@/components/ui-v2/Popover/computePosition';

export interface ActionMenuItem {
  value: string;
  label: string;
  /** Secondary line under the label. */
  description?: string;
  icon?: IconLookup;
  /** A face or disc in place of the icon (a person, a group): pickers. */
  leading?: ReactNode;
  /** Shows a check mark (single or multi-select state). */
  checked?: boolean;
  /** Destructive action, rendered red. */
  danger?: boolean;
  disabled?: boolean;
  /**
   * How the item describes itself to the assistant inside a hinted region (inert elsewhere): an
   * action pressed exactly as a member's click; declare `effect` (an undeclared one always asks
   * the member). `false` opts out.
   */
  ai?: AiHint;
}

export interface ActionMenuSection {
  /** Heading (sectioned) or row label (drill-down). */
  title?: string;
  /** Row icon in drill-down mode. */
  icon?: IconLookup;
  /** Row hint in drill-down mode; defaults to the item count, or the checked item. */
  hint?: string;
  items: ActionMenuItem[];
}

export interface ActionMenuProps {
  /** Flat items, or `sections` for grouped menus. */
  items?: ActionMenuItem[];
  sections?: ActionMenuSection[];
  /**
   * How sections render: `sections` = all items under sticky headings; `drilldown` = only the
   * sections at first, each opening its items in place (with a back header).
   */
  navigation?: 'sections' | 'drilldown';
  /** Noun for the default drill-down hint ("5 fields"). */
  itemNoun?: [singular: string, plural: string];
  onSelect: (value: string) => void;
  /** Render the trigger; wire `toggle` to its click and spread `triggerProps` for a11y. */
  trigger?: (
    toggle: () => void,
    open: boolean,
    triggerProps: { 'aria-haspopup': 'menu'; 'aria-expanded': boolean; 'aria-controls': string }
  ) => ReactNode;
  /** Controlled mode: the host owns the open state (e.g. its own button opens the menu)… */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** …and the element the menu anchors to. */
  anchorRef?: RefObject<HTMLElement | null>;
  /** Keep the menu open after a selection (multi-select). */
  keepOpen?: boolean;
  width?: number | string;
  side?: FloatingSide;
  align?: FloatingAlign;
  /** Cap for the list height; the list scrolls inside beyond it. */
  maxHeight?: number;
  boundary?: PopoverBoundary;
  ariaLabel?: string;
  className?: string;
  /** Message when there are no items. */
  emptyText?: string;
  /**
   * Search box above the list. `auto` turns it on for more than 8 items. While searching, matches
   * from every section show as one flat list, each labelled with its section.
   */
  searchable?: boolean | 'auto';
  searchPlaceholder?: string;
  /**
   * Server-side search: the host filters `items` itself (a directory query, say). The menu reports
   * each change of the search text and shows the items as given, without filtering them again.
   */
  onSearchChange?: (query: string) => void;
  /** Extra rows pinned under the list (e.g. "Custom…"); always shown, not searched. */
  footerItems?: ActionMenuItem[];
  /** How the open menu describes itself to the assistant (a container; see Popover). */
  ai?: AiHint;
}

// Surfaces match the legacy DropDown so old and new menus look the same.
// The system menu panel (Menu, Select, Popover): white, hairline, drop shadow; glass over a busy background.
const SOLID = 'bg-[var(--sys-surface)] border border-[color:var(--sys-border)] [box-shadow:var(--ds-shadow-drop-lg)]';
const GLASSY = 'bg-[rgba(var(--bg-solid-primary-rgb),0.92)] backdrop-blur-xl border border-[color:var(--sys-border)] [box-shadow:var(--ds-shadow-drop-lg)]';
const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

/** One row of the list: an item, or (drill-down root) a section that opens. */
type Row =
  | { kind: 'item'; item: ActionMenuItem; heading?: string; context?: string }
  | { kind: 'section'; index: number; section: ActionMenuSection };

/**
 * An item's slot (`role="none"`): inside a hinted region it registers the item as an action whose
 * press clicks the row, the same path as a member's click. The anchor is this slot, so the row keeps
 * its own id (the list's active descendant).
 */
function MenuItemSlot({
  item,
  children,
}: {
  item: ActionMenuItem;
  children: (rowRef: RefObject<HTMLDivElement | null>) => ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const aiItem = useAiPrimitive<HTMLDivElement>(
    {
      primitive: 'button',
      type: 'menu-item',
      children: item.label,
      disabled: item.disabled,
      state: item.checked === undefined ? undefined : { checked: booleanValue(item.checked) },
      onInvoke: () => rowRef.current?.click(),
    },
    item.ai
  );
  const { onFocus: _slotFocus, ...aiAnchor } = aiItem.props;
  void _slotFocus;
  return (
    <div ref={aiItem.active ? aiItem.ref : undefined} role="none" {...aiAnchor}>
      {children(rowRef)}
    </div>
  );
}

function sectionHint(section: ActionMenuSection, noun: [string, string]): string {
  if (section.hint) return section.hint;
  const checked = section.items.find(i => i.checked);
  if (checked) return `Current: ${checked.label}`;
  const n = section.items.length;
  return `${n} ${n === 1 ? noun[0] : noun[1]}`;
}

/**
 * Anchored menu built on Popover: fits inside the modal, scrolls inside itself, flips above when
 * needed, and is keyboard operable (arrows, Home/End, Enter/Space, Escape; → / ← in drill-down).
 */
/**
 * The system's full menu (ui-v2 PopoverMenu, restyled onto the system menu panel and rows): flat,
 * sectioned or drill-down, searchable (locally or server-side), checkable, with pinned footer rows,
 * a trigger render prop or a controlled anchor. Opens and closes with the pop motion.
 */
export function ActionMenu({
  items,
  sections,
  navigation = 'sections',
  itemNoun = ['item', 'items'],
  onSelect,
  trigger,
  keepOpen = false,
  width = 240,
  side = 'bottom',
  align = 'start',
  maxHeight = 360,
  boundary,
  ariaLabel,
  className,
  emptyText = 'Nothing to choose from',
  searchable = false,
  searchPlaceholder = 'Search…',
  onSearchChange,
  footerItems = [],
  ai,
  open: openProp,
  onOpenChange,
  anchorRef: anchorProp,
}: ActionMenuProps) {
  const [openState, setOpenState] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openState;
  const setOpen = useCallback(
    (next: boolean) => {
      if (!controlled) setOpenState(next);
      onOpenChange?.(next);
    },
    [controlled, onOpenChange]
  );
  const ownAnchor = useRef<HTMLDivElement>(null);
  const anchorRef = anchorProp ?? ownAnchor;
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const menuId = useId();
  const reduceMotion = useReducedMotion();
  const { hasBackground } = useAppBackground();

  const groups: ActionMenuSection[] = sections ?? [{ items: items ?? [] }];
  const drill = navigation === 'drilldown' && !!sections;
  // Drill-down: null = the section list; a number = inside that section.
  const [level, setLevel] = useState<number | null>(null);
  const [active, setActive] = useState(-1);
  // The section row to land back on when leaving a section.
  const cameFrom = useRef<number | null>(null);

  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const hasSearch = searchable === true || (searchable === 'auto' && total > 8);
  const q = onSearchChange ? '' : query.trim().toLowerCase();
  useEffect(() => {
    onSearchChange?.(query.trim());
    // Reports the text only; a new callback identity is not a new search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  const matches = (item: ActionMenuItem, section?: string) =>
    `${item.label} ${item.description ?? ''} ${section ?? ''}`.toLowerCase().includes(q);

  const baseRows: Row[] = q
    ? groups.flatMap(g =>
        g.items.filter(item => matches(item, g.title)).map(item => ({ kind: 'item' as const, item, context: g.title }))
      )
    : drill && level === null
      ? groups.map((section, index) => ({ kind: 'section' as const, index, section }))
      : drill && level !== null
        ? (groups[level]?.items ?? []).map(item => ({ kind: 'item' as const, item }))
        : groups.flatMap(g => g.items.map((item, i) => ({ kind: 'item' as const, item, heading: i === 0 ? g.title : undefined })));
  const rows: Row[] = [...baseRows, ...footerItems.map(item => ({ kind: 'item' as const, item }))];

  const enabled = rows.map((r, i) => (r.kind === 'item' && r.item.disabled ? -1 : i)).filter(i => i >= 0);

  const close = useCallback(() => {
    setOpen(false);
    setActive(-1);
    setLevel(null);
    setQuery('');
  }, [setOpen]);

  // Escape clears an active search before it closes the menu.
  const onEscape = useCallback(() => {
    if (!query) return false;
    setQuery('');
    return true;
  }, [query]);

  const startIndex = (list: Row[]) => {
    const checked = list.findIndex(r =>
      r.kind === 'item' ? r.item.checked && !r.item.disabled : r.section.items.some(i => i.checked)
    );
    return checked >= 0 ? checked : list.findIndex(r => !(r.kind === 'item' && r.item.disabled));
  };

  // Start on the checked row if any.
  useEffect(() => {
    if (!open) return;
    setActive(startIndex(rows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Once the layer is visible, move focus in so typing and arrows work immediately.
  // The layer can still be computing as hidden for a frame after it is positioned, and browsers
  // ignore focus() on hidden elements; retry for a few frames until focus actually lands.
  const focusInitial = useCallback(() => {
    let frames = 0;
    const attempt = () => {
      const el = searchRef.current ?? listRef.current;
      if (!el || !el.isConnected) return;
      el.focus({ preventScroll: true });
      if (document.activeElement !== el && ++frames < 10) requestAnimationFrame(attempt);
    };
    attempt();
  }, []);

  // Keep the active row visible, scrolling only the list (not the page behind the menu).
  useEffect(() => {
    if (!open || active < 0) return;
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!list || !el) return;
    const stickyHeight = list.querySelector<HTMLElement>('[data-menu-sticky]')?.offsetHeight ?? 0;
    const top = el.offsetTop - stickyHeight;
    const bottom = el.offsetTop + el.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [open, active, level]);

  const enter = (index: number) => {
    cameFrom.current = index;
    const next = (groups[index]?.items ?? []).map(item => ({ kind: 'item' as const, item }));
    setLevel(index);
    setActive(startIndex(next));
    if (listRef.current) listRef.current.scrollTop = 0;
    (searchRef.current ?? listRef.current)?.focus({ preventScroll: true });
  };

  const back = () => {
    setLevel(null);
    setActive(cameFrom.current ?? 0);
    (searchRef.current ?? listRef.current)?.focus({ preventScroll: true });
  };

  const activate = (i: number) => {
    const row = rows[i];
    if (!row) return;
    if (row.kind === 'section') return enter(row.index);
    if (row.item.disabled) return;
    onSelect(row.item.value);
    if (!keepOpen) close();
    else if (q) searchRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const pos = enabled.indexOf(active);
    const move = (to: number) => {
      e.preventDefault();
      if (enabled.length) setActive(enabled[(to + enabled.length) % enabled.length]);
    };
    switch (e.key) {
      case 'ArrowDown':
        return move(pos + 1);
      case 'ArrowUp':
        return move(pos <= 0 ? enabled.length - 1 : pos - 1);
      case 'Home':
        return move(0);
      case 'End':
        return move(enabled.length - 1);
      case 'ArrowRight':
        if (drill && !q && level === null && rows[active]?.kind === 'section') {
          e.preventDefault();
          activate(active);
        }
        return;
      case 'ArrowLeft':
      case 'Backspace':
        // In the search box these keys edit the text.
        if (e.target === searchRef.current) return;
        if (drill && !q && level !== null) {
          e.preventDefault();
          back();
        }
        return;
      case ' ':
        if (e.target === searchRef.current) return;
        e.preventDefault();
        return activate(active);
      case 'Enter':
        e.preventDefault();
        return activate(active);
      case 'Tab':
        return close();
    }
  };

  const section = drill && level !== null && !q ? groups[level] : null;
  // New search, new results: start at the first match.
  useEffect(() => {
    if (open && q) setActive(rows.findIndex(r => !(r.kind === 'item' && r.item.disabled)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const layer = (
    <Popover
      open={open}
      onClose={close}
      anchorRef={anchorRef}
      width={width}
      side={side}
      align={align}
      maxHeight={maxHeight}
      boundary={boundary}
      onEscape={onEscape}
      onReady={focusInitial}
      className={cn(hasBackground ? GLASSY : SOLID, 'overflow-hidden rounded-[var(--ds-radius-6xl)]')}
      ai={ai === false ? false : { type: 'menu', ...ai, label: ai?.label ?? section?.title ?? ariaLabel }}
    >
      {hasSearch && (
        <div className="m-1.5 mb-0 flex h-9 shrink-0 items-center gap-2 rounded-full border border-[color:var(--sys-border-control)] bg-[var(--sys-surface-sunken)] px-3 focus-within:border-[color:var(--ds-stroke-indigo-solid-primary)] focus-within:[box-shadow:var(--ds-shadow-focus-primary)]">
          <FontAwesomeIcon icon={faMagnifyingGlass} className="h-3.5 w-3.5 text-text-tertiary" />
          <input
            ref={searchRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            aria-controls={menuId}
            aria-activedescendant={active >= 0 ? `${menuId}-${level ?? 'root'}-${active}` : undefined}
            className="ds-text-p-sm min-w-0 flex-1 bg-transparent text-text-primary outline-none placeholder:text-text-tertiary"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                searchRef.current?.focus();
              }}
              className="flex h-5 w-5 items-center justify-center rounded-full text-text-tertiary hover:bg-gray-fill-quaternary hover:text-text-secondary"
            >
              <FontAwesomeIcon icon={faXmark} className="h-3 w-3" />
            </button>
          )}
        </div>
      )}
      <div
        ref={listRef}
        id={menuId}
        role="menu"
        aria-label={section?.title ?? ariaLabel}
        aria-activedescendant={active >= 0 ? `${menuId}-${level ?? 'root'}-${active}` : undefined}
        // Reachable with Tab (e.g. from the search field); it also makes the scroll area keyboard-operable.
        tabIndex={0}
        onKeyDown={onKeyDown}
        data-popover-scroll
        data-ds-scroll-root=""
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 outline-none"
      >
        {section && (
          // A menu may only contain menu items, so the back header is one (← does the same).
          <div
            role="menuitem"
            data-menu-sticky
            onClick={back}
            aria-label={`Back to all groups from ${section.title ?? ''}`}
            className="sticky top-0 z-[1] mb-1 flex w-full cursor-pointer items-center gap-3 rounded-[var(--ds-radius-lg)] bg-[var(--sys-surface)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--ds-bg-states-gray-accent-default)]"
          >
            <FontAwesomeIcon icon={faChevronLeft} className="h-3 w-3 text-text-tertiary" />
            {section.icon && <FontAwesomeIcon icon={section.icon} className="h-3.5 w-3.5 text-text-secondary" />}
            <span className="truncate text-[13px] font-semibold text-text-primary">{section.title}</span>
          </div>
        )}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            // Searching updates in place (no slide per keystroke); only moving between levels animates.
            key={drill ? `level-${level ?? 'root'}` : 'flat'}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: level === null ? -16 : 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: level === null ? 16 : -16 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
          >
            {baseRows.length === 0 && (
              <p className="ds-text-p-sm px-3 py-2.5 text-text-tertiary">{q ? `No matches for “${query.trim()}”` : emptyText}</p>
            )}
            {rows.map((row, i) => {
              const id = `${menuId}-${level ?? 'root'}-${i}`;
              const isActive = i === active;
              if (row.kind === 'section') {
                const hasChecked = row.section.items.some(it => it.checked);
                return (
                  <div
                    key={`section-${row.index}`}
                    id={id}
                    data-index={i}
                    role="menuitem"
                    aria-haspopup="menu"
                    onPointerEnter={() => setActive(i)}
                    onClick={() => activate(i)}
                    className={cn(
                      'flex min-h-10 cursor-pointer select-none items-center gap-3 rounded-[var(--ds-radius-lg)] px-3 transition-colors duration-100',
                      isActive && 'bg-[var(--ds-bg-states-gray-accent-default)]'
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center',
                        hasChecked ? 'text-primary-shades-base' : 'text-text-tertiary'
                      )}
                    >
                      {row.section.icon && <FontAwesomeIcon icon={row.section.icon} />}
                    </span>
                    <span className="flex min-w-0 flex-1 items-center gap-3 py-2">
                      <span className="flex min-w-0 flex-1 flex-col text-left">
                        <span className="ds-text-p-sm truncate font-medium text-text-primary">{row.section.title}</span>
                        <span className={cn('truncate text-[12px] leading-4', hasChecked ? 'text-primary-shades-base' : 'text-text-tertiary')}>
                          {sectionHint(row.section, itemNoun)}
                        </span>
                      </span>
                      <FontAwesomeIcon icon={faChevronRight} className="h-3 w-3 shrink-0 text-text-tertiary" />
                    </span>
                  </div>
                );
              }
              const { item, heading, context } = row;
              return (
                <MenuItemSlot key={`${item.value}-${i}`} item={item}>
                  {rowRef => (
                    <>
                      {heading && (
                        <div
                          data-menu-sticky
                          className="ds-text-p-xs sticky top-0 z-[1] bg-[var(--sys-surface)] px-3 pb-1 pt-2.5 font-semibold text-text-tertiary"
                        >
                          {heading}
                        </div>
                      )}
                      <div
                        ref={rowRef}
                        id={id}
                        data-index={i}
                        // Checkable items say so in their role; plain actions carry no checked state.
                        role={item.checked === undefined ? 'menuitem' : keepOpen ? 'menuitemcheckbox' : 'menuitemradio'}
                        aria-disabled={item.disabled || undefined}
                        aria-checked={item.checked}
                        onPointerEnter={() => !item.disabled && setActive(i)}
                        onClick={() => activate(i)}
                        className={cn(
                          'flex min-h-10 cursor-pointer select-none items-center gap-3 rounded-[var(--ds-radius-lg)] px-3 transition-colors duration-100',
                          isActive && 'bg-[var(--ds-bg-states-gray-accent-default)]',
                          item.disabled && 'cursor-not-allowed opacity-50'
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center',
                            item.danger ? 'text-[var(--ds-text-error-tertiary)]' : 'text-text-tertiary'
                          )}
                        >
                          {item.leading && !item.checked ? (
                            item.leading
                          ) : item.checked ? (
                            <FontAwesomeIcon icon={faCheck} className="text-primary-shades-base" />
                          ) : item.icon ? (
                            <FontAwesomeIcon icon={item.icon} />
                          ) : null}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col py-2 text-left">
                          <span className={cn('ds-text-p-sm truncate font-medium', item.danger ? 'text-[var(--ds-text-error-tertiary)]' : 'text-text-primary')}>
                            {item.label}
                          </span>
                          {(item.description || context) && (
                            <span className="ds-text-p-xs truncate text-text-tertiary">
                              {context && <span className="font-medium text-text-secondary">{context}</span>}
                              {context && item.description && ' · '}
                              {item.description}
                            </span>
                          )}
                        </span>
                      </div>
                    </>
                  )}
                </MenuItemSlot>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </Popover>
  );

  if (!trigger) return layer;
  return (
    <div ref={ownAnchor} className={cn('relative inline-flex', className)} onClick={e => e.stopPropagation()}>
      {trigger(() => (open ? close() : setOpen(true)), open, {
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': menuId,
      })}
      {layer}
    </div>
  );
}
export default ActionMenu;
