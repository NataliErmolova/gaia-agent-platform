'use client';
import '../tokens/tokens.css';
import '../tokens/semantic.css';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { formatDateLocal, parseDateLocal } from '@/lib/helpers/convertDateFormat';
import { affordance, dateValue, useAiPrimitive } from '@/lib/ai';
import type { AiHint, TypedValue } from '@/lib/ai';
import { DAY_PARAM, aiAnchor, aiRef, readDayArg, selectAffordance, selectHandler, useMergedRef, withAiFocus, } from '@/components/ui/aiPrimitiveProps';
import { useAiButton } from '@/components/ui/aiShell';
import { MONTH_LABELS, daysInMonth, periodToRange, periodYearOptions, rangeToPeriod } from '@/lib/realtime/datePeriod';
import type { DatePeriod } from '@/lib/realtime/datePeriod';
import { FloatingPortal, useDismiss, useFloating } from '../floating';
import { Presence, SPRING, SlideSwap, Swap, slideVariants, useMotionPreset } from '../motion';
import type { MotionDirection } from '../motion';
import { Field } from '../Field/Field';
import { deprecated } from '../vocabulary';
import { Button } from '../Button/Button';
import { Z } from '../Layers/z';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_MIN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const WEEKDAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_ARIA = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const strip = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const monthIndex = (d: Date) => d.getFullYear() * 12 + d.getMonth();
const dayKey = (d: Date) => formatDateLocal(d);
const sameDay = (a: Date | null | undefined, b: Date | null | undefined) => !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
function shiftMonthKeepDay(d: Date, n: number) {
    const first = addMonths(d, n);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last));
}
function toDay(value?: string | null): Date | null {
    if (!value)
        return null;
    const part = value.slice(0, 10);
    if (ISO_DAY.test(part))
        return parseDateLocal(part);
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : strip(parsed);
}
function orderEdges(a: Date | null, b: Date | null): [
    Date | null,
    Date | null
] {
    if (!a || !b)
        return [a, b];
    return a.getTime() <= b.getTime() ? [a, b] : [b, a];
}
const accentVar = (color?: string) => ({ ['--cal-accent' as string]: color ?? 'var(--sys-indigo)' }) as CSSProperties;
const Chevron = ({ dir, className }: {
    dir: 'left' | 'right' | 'down';
    className?: string;
}) => (<svg viewBox="0 0 16 16" fill="none" aria-hidden className={cn('size-3.5', className)}>
    <path d={dir === 'left' ? 'M10 3.5 5.5 8l4.5 4.5' : dir === 'right' ? 'M6 3.5 10.5 8 6 12.5' : 'M3.5 6 8 10.5 12.5 6'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>);
const DoubleChevron = ({ dir }: {
    dir: 'left' | 'right';
}) => (<svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-3.5">
    <path d={dir === 'left' ? 'M8 3.5 3.5 8 8 12.5M12.5 3.5 8 8l4.5 4.5' : 'M8 3.5 12.5 8 8 12.5M3.5 3.5 8 8l-4.5 4.5'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>);
const CalendarGlyph = ({ className }: {
    className?: string;
}) => (<svg viewBox="0 0 20 20" fill="none" aria-hidden className={className}>
    <rect x="3" y="4.5" width="14" height="12.5" rx="2.5" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M3 8.5h14M7 2.75v3.5M13 2.75v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>);
const ClockGlyph = ({ className }: {
    className?: string;
}) => (<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
    <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M8 4.75V8l2.25 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>);
const ResetGlyph = () => (<svg viewBox="0 0 20 20" fill="none" aria-hidden>
    <path d="M4.5 9.5a5.5 5.5 0 1 1 1.6 4.4M4.5 5v4.5H9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>);
const CheckGlyph = () => (<svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-3 shrink-0 text-[var(--sys-accent-text)]">
    <path d="M3 8.5 6.5 12 13 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>);
const FOCUS_RING = 'outline-none focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]';
const LIST_PANEL = 'overflow-y-auto rounded-2xl border border-[color:var(--sys-border)] bg-[var(--sys-surface)] p-1 [box-shadow:var(--ds-shadow-drop-lg)] outline-none';
const FADE_VARIANTS = { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } };
function SlideBlock({ id, direction, className, children }: {
    id: string;
    direction: MotionDirection;
    className?: string;
    children: ReactNode;
}) {
    const reduced = useReducedMotion() ?? false;
    return (<div className={cn('relative', className)}>
      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <motion.div key={id} custom={direction} variants={reduced ? FADE_VARIANTS : slideVariants} initial="enter" animate="center" exit="exit" transition={reduced ? { duration: 0.12 } : { y: SPRING.smooth, opacity: { duration: 0.16 } }}>
          {children}
        </motion.div>
      </AnimatePresence>
    </div>);
}
function AutoHeight({ className, children }: {
    className?: string;
    children: ReactNode;
}) {
    const reduced = useReducedMotion() ?? false;
    const inner = useRef<HTMLDivElement>(null);
    const [height, setHeight] = useState<number | 'auto'>('auto');
    useLayoutEffect(() => {
        const el = inner.current;
        if (!el)
            return;
        const measure = () => setHeight(el.offsetHeight);
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return (<motion.div className={className} initial={false} animate={{ height }} transition={reduced ? { duration: 0 } : SPRING.smooth}>
      <div ref={inner}>{children}</div>
    </motion.div>);
}
function useCalendarNav(initial: Date, months: number, autoFocus: boolean) {
    const [view, setView] = useState(() => monthStart(initial));
    const [direction, setDirection] = useState<MotionDirection>('forward');
    const [focusDay, setFocusDay] = useState(() => strip(initial));
    const [focusTick, setFocusTick] = useState(autoFocus ? 1 : 0);
    const rootRef = useRef<HTMLDivElement>(null);
    const first = monthIndex(view);
    const visible = (d: Date) => monthIndex(d) >= first && monthIndex(d) < first + months;
    const goTo = (target: Date) => {
        const t = monthStart(target);
        if (t.getTime() === view.getTime())
            return;
        setDirection(t.getTime() < view.getTime() ? 'back' : 'forward');
        setView(t);
    };
    const shift = (n: number) => goTo(addMonths(view, n));
    const reveal = (d: Date) => {
        setFocusDay(strip(d));
        if (!visible(d))
            goTo(d);
    };
    const moveFocus = (d: Date) => {
        const day = strip(d);
        setFocusDay(day);
        setFocusTick(t => t + 1);
        if (monthIndex(day) < first)
            goTo(day);
        else if (monthIndex(day) >= first + months)
            goTo(addMonths(day, -(months - 1)));
    };
    useEffect(() => {
        if (!focusTick)
            return;
        rootRef.current
            ?.querySelector<HTMLElement>(`[data-view="${dayKey(monthStart(focusDay))}"]:not([data-leaving]) [data-day="${dayKey(focusDay)}"]`)
            ?.focus({ preventScroll: true });
    }, [focusTick]);
    return { view, direction, focusDay, setFocusDay, tabDay: visible(focusDay) ? focusDay : view, goTo, shift, reveal, moveFocus, rootRef };
}
function keyTarget(e: ReactKeyboardEvent, from: Date): Date | null {
    switch (e.key) {
        case 'ArrowLeft':
            return addDays(from, -1);
        case 'ArrowRight':
            return addDays(from, 1);
        case 'ArrowUp':
            return addDays(from, -7);
        case 'ArrowDown':
            return addDays(from, 7);
        case 'Home':
            return addDays(from, -from.getDay());
        case 'End':
            return addDays(from, 6 - from.getDay());
        case 'PageUp':
            return shiftMonthKeepDay(from, e.shiftKey ? -12 : -1);
        case 'PageDown':
            return shiftMonthKeepDay(from, e.shiftKey ? 12 : 1);
        default:
            return null;
    }
}
export type CalendarLook = 'tile' | 'dot';
interface DayState {
    disabled: boolean;
    selected: boolean;
    isStart: boolean;
    isEnd: boolean;
    inRange: boolean;
    spans: boolean;
    today: boolean;
}
interface MonthGridProps {
    month: Date;
    look: CalendarLook;
    tabDay: Date;
    dayState: (d: Date) => DayState;
    onPick: (d: Date) => void;
    onFocusDay: (d: Date) => void;
    onHover?: (d: Date | null) => void;
    onKeyDown: (e: ReactKeyboardEvent) => void;
}
type Cell = {
    date: Date;
    outside: boolean;
} | null;
function buildCells(year: number, month: number, withOutside: boolean): Cell[] {
    const firstDay = new Date(year, month, 1).getDay();
    const total = new Date(year, month + 1, 0).getDate();
    const cells: Cell[] = [];
    for (let i = firstDay - 1; i >= 0; i--)
        cells.push(withOutside ? { date: new Date(year, month, -i), outside: true } : null);
    for (let d = 1; d <= total; d++)
        cells.push({ date: new Date(year, month, d), outside: false });
    if (withOutside)
        while (cells.length < 42)
            cells.push({ date: new Date(year, month, cells.length - firstDay + 1), outside: true });
    return cells;
}
function MonthGrid({ month, look, tabDay, dayState, onPick, onFocusDay, onHover, onKeyDown }: MonthGridProps) {
    const present = useIsPresent();
    const year = month.getFullYear();
    const m = month.getMonth();
    const tile = look === 'tile';
    const cells = useMemo(() => buildCells(year, m, !tile), [year, m, tile]);
    const weeks: Cell[][] = [];
    for (let i = 0; i < cells.length; i += 7)
        weeks.push(cells.slice(i, i + 7));
    return (<div role="grid" aria-label={`${MONTHS[m]} ${year}`} data-view={dayKey(month)} data-leaving={present ? undefined : ''} onKeyDown={onKeyDown} onMouseLeave={() => onHover?.(null)}>
      <div role="row" className={cn('grid grid-cols-7', tile ? 'mb-2 gap-1' : 'mb-1 gap-y-1')}>
        {(tile ? WEEKDAYS : WEEKDAYS_MIN).map((d, i) => (<div key={d} role="columnheader" aria-label={WEEKDAYS_FULL[i]} className={cn('flex items-center justify-center font-medium text-[var(--ds-text-default-tertiary)]', tile ? 'ds-text-p-xs py-1' : 'h-8 text-[11px]')}>
            {d}
          </div>))}
      </div>
      <div className={cn('grid grid-cols-7', tile ? 'gap-1' : 'gap-y-1')}>
        {weeks.map((week, w) => (<div key={w} role="row" className="contents">
            {week.map((cell, i) => {
                if (!cell)
                    return <div key={`blank-${i}`} role="gridcell" className="aspect-square"/>;
                const { date, outside } = cell;
                if (outside) {
                    return (<div key={dayKey(date)} role="gridcell" className="flex h-9 items-center justify-center">
                    <span aria-hidden className="text-[13px] font-medium text-[var(--ds-text-default-quaternary)] opacity-40">
                      {date.getDate()}
                    </span>
                  </div>);
                }
                const s = dayState(date);
                const endpoint = s.selected || s.isStart || s.isEnd;
                const common = {
                    type: 'button' as const,
                    'data-day': dayKey(date),
                    'data-ai-skip': 'carried by the calendar (select / select-range)',
                    tabIndex: sameDay(date, tabDay) ? 0 : -1,
                    'aria-label': DAY_ARIA.format(date),
                    'aria-disabled': s.disabled || undefined,
                    'aria-current': s.today ? ('date' as const) : undefined,
                    onClick: () => !s.disabled && onPick(date),
                    onFocus: () => onFocusDay(date),
                    onMouseEnter: () => !s.disabled && onHover?.(date),
                };
                return tile ? (<div key={dayKey(date)} role="gridcell" aria-selected={endpoint || s.inRange} className="aspect-square">
                  <button {...common} className={cn('ds-text-p-sm flex size-full items-center justify-center rounded-[var(--ds-radius-sm)] transition-[background-color,color,box-shadow] duration-150', FOCUS_RING, s.disabled
                        ? 'cursor-not-allowed bg-[var(--ds-bg-surface-gray-fill-quaternary)] text-[var(--ds-text-default-quaternary)]'
                        : endpoint
                            ? 'bg-[var(--cal-accent)] font-medium text-[var(--ds-text-oncolor-primary)] [box-shadow:var(--sys-shadow-card)]'
                            : s.inRange
                                ? 'bg-[var(--ds-bg-states-indigo-accent-focus)] text-[var(--ds-text-indigo-tertiary)]'
                                : s.today
                                    ? 'bg-[var(--ds-bg-states-indigo-accent-default)] font-medium text-[var(--cal-accent)] hover:bg-[var(--ds-bg-states-indigo-accent-hover)]'
                                    : 'text-[var(--ds-text-default-primary)] hover:bg-[var(--ds-bg-states-gray-accent-default)]')}>
                    {date.getDate()}
                  </button>
                </div>) : (<div key={dayKey(date)} role="gridcell" aria-selected={endpoint || s.inRange} className="relative flex h-9 items-center justify-center">
                  {s.spans && (s.inRange || s.isStart || s.isEnd) && (<span aria-hidden className="pointer-events-none absolute inset-y-[4px] bg-[color-mix(in_srgb,var(--cal-accent)_12%,transparent)]" style={{ left: s.isStart ? '50%' : 0, right: s.isEnd ? '50%' : 0 }}/>)}
                  <button {...common} style={{ zIndex: Z.raised }} className={cn('relative flex size-8 items-center justify-center rounded-full border text-[13px] transition-[background-color,color,border-color,box-shadow] duration-150', FOCUS_RING, s.disabled
                        ? 'cursor-not-allowed border-transparent font-medium text-[var(--ds-text-default-quaternary)] opacity-40'
                        : endpoint
                            ? 'border-transparent bg-[var(--cal-accent)] font-semibold text-[var(--ds-text-oncolor-primary)]'
                            : cn('font-medium text-[var(--ds-text-default-primary)] hover:bg-[var(--ds-bg-states-gray-accent-default)]', s.today ? 'border-[color:var(--sys-border)]' : 'border-transparent'))}>
                    {date.getDate()}
                  </button>
                </div>);
            })}
          </div>))}
      </div>
    </div>);
}
function NavButton({ label, onClick, round, hidden, children }: {
    label: string;
    onClick: () => void;
    round?: boolean;
    hidden?: boolean;
    children: ReactNode;
}) {
    return (<button type="button" aria-label={label} title={label} tabIndex={hidden ? -1 : undefined} aria-hidden={hidden || undefined} data-ai-skip="month navigation: select / select-range take any day" onClick={onClick} className={cn('flex size-8 shrink-0 items-center justify-center text-[var(--ds-text-default-secondary)] transition-[background-color,box-shadow] duration-150 hover:bg-[var(--ds-bg-states-gray-accent-default)]', FOCUS_RING, round ? 'rounded-full' : 'rounded-[var(--ds-radius-sm)]', hidden && 'invisible')}>
      {children}
    </button>);
}
export interface CalendarRange {
    from?: string | null;
    to?: string | null;
}
interface CalendarCommonProps {
    min?: string;
    max?: string;
    isDateDisabled?: (day: string) => boolean;
    months?: 1 | 2;
    look?: CalendarLook;
    accentColor?: string;
    onClose?: () => void;
    autoFocus?: boolean;
    className?: string;
    ai?: AiHint;
}
export interface CalendarSingleProps extends CalendarCommonProps {
    mode?: 'single';
    value?: string | null;
    onValueChange?: (day: string) => void;
}
export interface CalendarRangeProps extends CalendarCommonProps {
    mode: 'range';
    range?: CalendarRange;
    onRangeChange?: (range: {
        from: string;
        to: string;
    }) => void;
    activeEdge?: 'from' | 'to';
    onActiveEdgeChange?: (next: 'from' | 'to') => void;
}
export type CalendarProps = CalendarSingleProps | CalendarRangeProps;
export function Calendar(props: CalendarProps) {
    const { min, max, isDateDisabled, look = 'tile', accentColor, onClose, autoFocus = false, className, ai } = props;
    const single = props.mode === 'range' ? null : props;
    const rangeProps = props.mode === 'range' ? props : null;
    const isRange = rangeProps !== null;
    const months = props.months ?? (isRange ? 2 : 1);
    const activeEdge = rangeProps?.activeEdge;
    const today = useMemo(() => strip(new Date()), []);
    const minDay = min?.slice(0, 10);
    const maxDay = max?.slice(0, 10);
    const [selected, setSelected] = useState<Date | null>(() => toDay(single?.value));
    const [rangeStart, setRangeStart] = useState<Date | null>(() => toDay(rangeProps?.range?.from));
    const [rangeEnd, setRangeEnd] = useState<Date | null>(() => toDay(rangeProps?.range?.to));
    const [hover, setHover] = useState<Date | null>(null);
    const [yearsOpen, setYearsOpen] = useState(false);
    const nav = useCalendarNav((isRange ? rangeStart : selected) ?? today, months, autoFocus);
    const yearsId = useId();
    const fade = useMotionPreset('fade');
    const singleValue = single?.value;
    const [seenValue, setSeenValue] = useState(singleValue);
    if (singleValue !== seenValue) {
        setSeenValue(singleValue);
        if (!isRange && singleValue !== undefined) {
            const d = toDay(singleValue);
            setSelected(d);
            if (d)
                nav.reveal(d);
        }
    }
    const rangeKey = `${rangeProps?.range?.from ?? ''}|${rangeProps?.range?.to ?? ''}`;
    const [seenRange, setSeenRange] = useState(rangeKey);
    if (rangeKey !== seenRange) {
        setSeenRange(rangeKey);
        if (isRange) {
            setRangeStart(toDay(rangeProps?.range?.from));
            setRangeEnd(toDay(rangeProps?.range?.to));
        }
    }
    const isDisabled = (d: Date) => {
        const k = dayKey(d);
        return (!!minDay && k < minDay) || (!!maxDay && k > maxDay) || !!isDateDisabled?.(k);
    };
    const pickSingle = (d: Date) => {
        if (isDisabled(d))
            return;
        setSelected(d);
        single?.onValueChange?.(dayKey(d));
    };
    const emitRange = (from: Date, to: Date) => rangeProps?.onRangeChange?.({ from: dayKey(from), to: dayKey(to) });
    const pickRangeDay = (d: Date) => {
        if (isDisabled(d) || !rangeProps)
            return;
        setHover(null);
        if (activeEdge) {
            const startMs = rangeStart?.getTime();
            const endMs = rangeEnd?.getTime();
            const clicked = d.getTime();
            if (activeEdge === 'from') {
                const endRef = endMs ?? startMs;
                if (endRef !== undefined && clicked > endRef) {
                    const nextStart = new Date(endRef);
                    setRangeStart(nextStart);
                    setRangeEnd(d);
                    emitRange(nextStart, d);
                }
                else {
                    setRangeStart(d);
                    if (rangeEnd)
                        emitRange(d, rangeEnd);
                }
                rangeProps.onActiveEdgeChange?.('to');
                return;
            }
            if (startMs !== undefined && clicked < startMs) {
                const nextEnd = new Date(startMs);
                setRangeStart(d);
                setRangeEnd(nextEnd);
                emitRange(d, nextEnd);
            }
            else {
                setRangeEnd(d);
                if (rangeStart)
                    emitRange(rangeStart, d);
            }
            rangeProps.onActiveEdgeChange?.('from');
            return;
        }
        if (!rangeStart || rangeEnd || d.getTime() < rangeStart.getTime()) {
            setRangeStart(d);
            setRangeEnd(null);
            return;
        }
        setRangeEnd(d);
        emitRange(rangeStart, d);
    };
    const pickRange = (from: Date, to: Date) => {
        if (isDisabled(from) || isDisabled(to))
            return;
        const [start, end] = orderEdges(from, to) as [
            Date,
            Date
        ];
        setRangeStart(start);
        setRangeEnd(end);
        nav.reveal(start);
        emitRange(start, end);
    };
    const pickEffect = ai ? ai.effect ?? 'view' : 'view';
    const aiState: Record<string, TypedValue> = isRange
        ? {
            ...(rangeStart ? { from: dateValue(dayKey(rangeStart)) } : {}),
            ...(rangeEnd ? { to: dateValue(dayKey(rangeEnd)) } : {}),
        }
        : selected
            ? { value: dateValue(dayKey(selected)) }
            : {};
    const aiBinding = useAiPrimitive<HTMLDivElement>({
        primitive: 'select',
        type: isRange ? 'date-range-picker' : 'date-picker',
        label: isRange ? 'Date range' : 'Date',
        state: aiState,
        affordances: [
            isRange
                ? affordance({
                    name: 'select-range',
                    kind: 'invoke',
                    effect: pickEffect,
                    description: 'Pick a date range',
                    params: { type: 'object', properties: { from: DAY_PARAM, to: DAY_PARAM }, required: ['from', 'to'] },
                })
                : affordance({
                    name: 'select',
                    kind: 'invoke',
                    effect: pickEffect,
                    description: 'Pick a date',
                    params: { type: 'object', properties: { value: DAY_PARAM }, required: ['value'] },
                }),
            ...(onClose ? [affordance({ name: 'close', kind: 'invoke', effect: 'view', description: 'Close' })] : []),
        ],
        onInvoke: (name, args) => {
            if (name === 'close')
                return onClose?.();
            if (name === 'select') {
                const day = readDayArg(args, 'value');
                if (day)
                    pickSingle(parseDateLocal(day));
                return;
            }
            if (name === 'select-range') {
                const from = readDayArg(args, 'from');
                const to = readDayArg(args, 'to');
                if (from && to)
                    pickRange(parseDateLocal(from), parseDateLocal(to));
            }
        },
    }, ai);
    const rootRef = useMergedRef(nav.rootRef, aiRef(aiBinding));
    const dayState = (d: Date): DayState => {
        const base = { disabled: isDisabled(d), today: sameDay(d, today) };
        if (!isRange)
            return { ...base, selected: sameDay(d, selected), isStart: false, isEnd: false, inRange: false, spans: false };
        const previewEnd = rangeEnd ?? (rangeStart && !activeEdge ? hover : null);
        const [lo, hi] = orderEdges(rangeStart, previewEnd);
        const t = d.getTime();
        return {
            ...base,
            selected: false,
            isStart: sameDay(d, lo),
            isEnd: sameDay(d, hi),
            inRange: !!lo && !!hi && t > lo.getTime() && t < hi.getTime(),
            spans: !!lo && !!hi,
        };
    };
    const onGridKey = (e: ReactKeyboardEvent) => {
        if (e.key === 'Escape') {
            if (!onClose)
                return;
            e.preventDefault();
            e.stopPropagation();
            onClose();
            return;
        }
        const next = keyTarget(e, nav.focusDay);
        if (!next)
            return;
        e.preventDefault();
        nav.moveFocus(next);
    };
    const onFocusDay = (d: Date) => {
        nav.setFocusDay(d);
        if (isRange)
            setHover(d);
    };
    const viewYear = nav.view.getFullYear();
    const years = useMemo(() => {
        const from = minDay ? Number(minDay.slice(0, 4)) : 1960;
        const to = maxDay ? Number(maxDay.slice(0, 4)) : Math.max(today.getFullYear(), viewYear);
        const list: number[] = [];
        for (let y = Math.min(from, viewYear); y <= Math.max(to, viewYear); y++)
            list.push(y);
        return list;
    }, [minDay, maxDay, today, viewYear]);
    return (<div ref={rootRef} {...aiAnchor(aiBinding.props)} data-ds-component="Calendar" className={cn('relative w-full bg-[var(--sys-surface)] p-2', className)} style={accentVar(accentColor)} onKeyDown={e => {
            if (e.key === 'Escape' && yearsOpen) {
                e.stopPropagation();
                setYearsOpen(false);
            }
        }}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <NavButton label="Previous year" onClick={() => nav.shift(-12)}>
            <DoubleChevron dir="left"/>
          </NavButton>
          <NavButton label="Previous month" onClick={() => nav.shift(-1)}>
            <Chevron dir="left"/>
          </NavButton>
        </div>
        <div className="flex items-center gap-1">
          <NavButton label="Next month" onClick={() => nav.shift(1)}>
            <Chevron dir="right"/>
          </NavButton>
          <NavButton label="Next year" onClick={() => nav.shift(12)}>
            <DoubleChevron dir="right"/>
          </NavButton>
        </div>
      </div>

      <AutoHeight>
        <div className="relative">
          <AnimatePresence mode="popLayout" initial={false}>
            {yearsOpen ? (<motion.div key="years" id={yearsId} initial={fade.initial} animate={fade.animate} exit={fade.exit}>
                <div className="mb-3 flex items-center justify-center">
                  <MonthTitle label={`${MONTHS[nav.view.getMonth()]} ${viewYear}`} id={dayKey(nav.view)} direction={nav.direction} expanded controls={yearsId} onToggle={() => setYearsOpen(false)}/>
                </div>
                <YearGrid years={years} current={viewYear} onPick={y => {
                nav.goTo(new Date(y, nav.view.getMonth(), 1));
                setYearsOpen(false);
            }}/>
              </motion.div>) : (<motion.div key="days" initial={fade.initial} animate={fade.animate} exit={fade.exit} className={cn(months === 2 && 'flex flex-col gap-6 sm-layout:flex-row')}>
                {Array.from({ length: months }, (_, i) => {
                const month = addMonths(nav.view, i);
                const label = `${MONTHS[month.getMonth()]} ${month.getFullYear()}`;
                return (<div key={i} className="min-w-0 flex-1">
                      <div className="mb-3 flex items-center justify-center">
                        {i === 0 ? (<MonthTitle label={label} id={dayKey(month)} direction={nav.direction} expanded={false} controls={yearsId} onToggle={() => setYearsOpen(true)}/>) : (<span className="ds-text-p-md px-2 py-1 font-medium text-[var(--ds-text-default-primary)]">
                            <SlideSwap id={dayKey(month)} direction={nav.direction}>
                              {label}
                            </SlideSwap>
                          </span>)}
                      </div>
                      <SlideBlock id={dayKey(month)} direction={nav.direction}>
                        <MonthGrid month={month} look={look} tabDay={nav.tabDay} dayState={dayState} onPick={isRange ? pickRangeDay : pickSingle} onFocusDay={onFocusDay} onHover={isRange ? setHover : undefined} onKeyDown={onGridKey}/>
                      </SlideBlock>
                    </div>);
            })}
              </motion.div>)}
          </AnimatePresence>
        </div>
      </AutoHeight>
    </div>);
}
function MonthTitle({ label, id, direction, expanded, controls, onToggle, }: {
    label: string;
    id: string;
    direction: MotionDirection;
    expanded: boolean;
    controls: string;
    onToggle: () => void;
}) {
    return (<button type="button" aria-expanded={expanded} aria-controls={expanded ? controls : undefined} aria-label={`${label}, choose year`} data-ai-skip="year list: select / select-range take any day" onClick={onToggle} className={cn('ds-text-p-md flex items-center gap-1 rounded-[var(--ds-radius-sm)] px-2 py-1 font-medium text-[var(--ds-text-default-primary)] transition-[background-color,box-shadow] duration-150 hover:bg-[var(--ds-bg-states-gray-accent-default)]', FOCUS_RING)}>
      <SlideSwap id={id} direction={direction}>
        {label}
      </SlideSwap>
      <Chevron dir="down" className={cn('size-3 text-[var(--ds-text-default-tertiary)] transition-transform duration-200', expanded && 'rotate-180')}/>
    </button>);
}
function YearGrid({ years, current, onPick }: {
    years: number[];
    current: number;
    onPick: (year: number) => void;
}) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const list = ref.current;
        const sel = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
        if (!list || !sel)
            return;
        list.scrollTop = sel.offsetTop - list.clientHeight / 2 + sel.offsetHeight / 2;
        sel.focus({ preventScroll: true });
    }, []);
    const onKeyDown = (e: ReactKeyboardEvent) => {
        const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -4 : e.key === 'ArrowDown' ? 4 : 0;
        if (!step)
            return;
        e.preventDefault();
        const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[Math.max(0, Math.min(buttons.length - 1, i + step))]?.focus();
    };
    return (<div ref={ref} role="group" aria-label="Year" onKeyDown={onKeyDown} className="relative grid max-h-[248px] grid-cols-4 gap-1 overflow-y-auto p-0.5">
      {years.map(y => (<button key={y} type="button" aria-pressed={y === current} data-ai-skip="year list: select / select-range take any day" onClick={() => onPick(y)} className={cn('ds-text-p-sm flex h-9 items-center justify-center rounded-[var(--ds-radius-sm)] transition-[background-color,color,box-shadow] duration-150', FOCUS_RING, y === current
                ? 'bg-[var(--cal-accent)] font-medium text-[var(--ds-text-oncolor-primary)]'
                : 'text-[var(--ds-text-default-secondary)] hover:bg-[var(--ds-bg-states-gray-accent-default)]')}>
          {y}
        </button>))}
    </div>);
}
export interface DatePickerProps {
    value?: string | null;
    defaultValue?: string | null;
    onValueChange?: (day: string) => void;
    onClear?: () => void;
    label?: ReactNode;
    placeholder?: string;
    description?: ReactNode;
    helperText?: ReactNode;
    error?: boolean | ReactNode;
    size?: 'md' | 'lg';
    background?: 'primary' | 'base';
    leadingIcon?: ReactNode;
    trailing?: ReactNode;
    min?: string;
    max?: string;
    isDateDisabled?: (day: string) => boolean;
    placement?: 'bottom' | 'top';
    accentColor?: string;
    name?: string;
    required?: boolean;
    disabled?: boolean;
    id?: string;
    formatValue?: (day: string) => string;
    className?: string;
    style?: CSSProperties;
    ai?: AiHint;
    ref?: Ref<HTMLButtonElement>;
}
const formatNumeric = (day: string) => {
    const d = toDay(day);
    return d ? d.toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }) : day;
};
export function DatePicker({ value, defaultValue, onValueChange, onClear, label, placeholder, description, helperText: helperTextProp, error, size = 'md', background = 'primary', leadingIcon, trailing, min, max, isDateDisabled, placement = 'bottom', accentColor, name, required, disabled = false, id, formatValue = formatNumeric, className, style, ai, ref, }: DatePickerProps) {
    if (helperTextProp !== undefined)
        deprecated('DatePicker', 'helperText', 'description');
    const helperText = description ?? helperTextProp;
    const autoId = useId();
    const fieldId = id ?? `ds-date-${autoId}`;
    const helpId = `${fieldId}-help`;
    const panelId = `${fieldId}-calendar`;
    const controlled = value !== undefined;
    const [own, setOwn] = useState(defaultValue ?? '');
    const current = (controlled ? value : own) ?? '';
    const filled = ISO_DAY.test(current.slice(0, 10));
    const [open, setOpen] = useState(false);
    const [fromKeyboard, setFromKeyboard] = useState(false);
    const frameRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const { floatingRef, setFloating, style: floatStyle, placement: side } = useFloating(frameRef, open, { side: placement, offset: 8 });
    const close = useCallback(() => {
        const inside = !!floatingRef.current?.contains(document.activeElement);
        setOpen(false);
        if (inside)
            triggerRef.current?.focus();
    }, [floatingRef]);
    useDismiss(open, close, useMemo(() => [frameRef, floatingRef], [floatingRef]));
    const labelText = typeof label === 'string' ? label : undefined;
    const aiLabel = (ai && ai.label) || labelText || placeholder || name || 'Date';
    const aiBinding = useAiPrimitive<HTMLButtonElement>({
        primitive: 'button',
        type: 'date-field',
        ariaLabel: aiLabel,
        disabled,
        open,
        ...(filled ? { state: { value: dateValue(current.slice(0, 10)) } } : {}),
    }, ai === false ? false : { ...(ai ?? {}), effect: 'view', description: (ai && ai.description) || 'Open the calendar to pick a date' });
    const triggerMergedRef = useMergedRef(useMergedRef(ref, triggerRef), aiRef(aiBinding));
    const calendarHint: AiHint = ai === false ? false : { label: aiLabel, ...(ai?.effect ? { effect: ai.effect } : {}) };
    const toggle = (keyboard: boolean) => {
        if (disabled)
            return;
        setFromKeyboard(keyboard);
        setOpen(o => !o);
    };
    const pick = (day: string) => {
        if (!controlled)
            setOwn(day);
        onValueChange?.(day);
        close();
    };
    const clear = () => {
        if (!controlled)
            setOwn('');
        onClear?.();
    };
    const invalid = !!error;
    const lg = size === 'lg';
    return (<div className={cn('min-w-0', className)} style={style}>
      <Field label={label} htmlFor={fieldId} description={helperText} error={error} helperId={helpId}>
        <div ref={frameRef} data-ds-component="DatePicker" data-filled={filled || undefined} className={cn('relative flex w-full items-center border transition-[border-color,box-shadow,background-color] duration-150', 'rounded-[var(--ds-radius-2xl)]', lg ? 'h-14 gap-3 px-4' : 'h-10 gap-2 px-3', background === 'primary'
            ? 'border-[color:var(--ds-stroke-default-accent-primary)] bg-[var(--ds-bg-surface-default-1)]'
            : 'border-[color:var(--ds-stroke-default-accent-tertiary)] bg-[var(--ds-bg-surface-gray-fill-quaternary)]', '[&[data-filled=true]:not(:focus-within)]:[box-shadow:var(--sys-shadow-card)]', !disabled && '[&:hover:not(:focus-within)]:border-[color:var(--ds-stroke-default-accent-tertiary)] [&:hover:not(:focus-within)]:[box-shadow:var(--sys-shadow-card)]', 'focus-within:border-[color:var(--ds-stroke-indigo-solid-primary)] focus-within:[box-shadow:var(--ds-shadow-focus-primary)]', open && '!border-[color:var(--ds-stroke-indigo-solid-primary)] ![box-shadow:var(--ds-shadow-focus-primary)]', invalid && '!border-[color:var(--ds-stroke-error-solid-primary)] ![box-shadow:var(--ds-shadow-focus-error)]', disabled && 'cursor-not-allowed !border-[color:var(--ds-stroke-default-accent-secondary)] !bg-transparent !shadow-none')}>
          <button id={fieldId} ref={triggerMergedRef} {...aiAnchor(aiBinding.props)} onFocus={withAiFocus(undefined, aiBinding.props)} type="button" disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined} aria-describedby={helperText || typeof error === 'string' ? helpId : undefined} onClick={e => toggle(e.detail === 0)} onKeyDown={e => {
            if (e.key === 'ArrowDown' && !open) {
                e.preventDefault();
                toggle(true);
            }
        }} className={cn('relative flex h-full min-w-0 flex-1 items-center gap-3 bg-transparent text-left outline-none', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}>
            {leadingIcon && <span className="flex size-5 shrink-0 items-center justify-center text-[var(--ds-text-default-tertiary)] [&_svg]:size-5">{leadingIcon}</span>}
            <Swap id={filled ? current : '__empty'} className={cn('ds-text-p-sm block min-w-0 truncate', disabled ? 'text-[var(--ds-text-default-quaternary)]' : filled ? 'text-[var(--ds-text-default-primary)]' : 'text-[var(--ds-text-default-tertiary)]')}>
              {filled ? formatValue(current.slice(0, 10)) : placeholder ?? 'Select date'}
            </Swap>
          </button>
          {onClear && (<Presence show={filled} preset="grow" className="flex shrink-0">
              <ClearButton onClick={clear} disabled={disabled} ai={ai === false ? false : undefined}/>
            </Presence>)}
          <span aria-hidden onClick={() => toggle(false)} className={cn('flex shrink-0 text-[var(--ds-text-default-tertiary)] [&_svg]:size-5', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}>
            {trailing ?? <CalendarGlyph />}
          </span>
          {name && (<input name={name} value={filled ? current.slice(0, 10) : ''} required={required} disabled={disabled} onChange={() => { }} onFocus={() => triggerRef.current?.focus()} tabIndex={-1} aria-hidden data-ai-skip="mirrors the date field for form submission" className="sr-only"/>)}
        </div>
      </Field>
      <FloatingPortal>
        <Presence show={open} preset="pop" side={side} ref={setFloating} id={panelId} role="dialog" aria-label={`${aiLabel}: calendar`} data-ds-component="DatePickerPanel" className="w-80 rounded-[var(--ds-radius-2xl)] border border-[color:var(--sys-border)] bg-[var(--sys-surface)] p-4 [box-shadow:var(--ds-shadow-drop-lg)] outline-none" style={{ ...floatStyle, zIndex: Z.popover }}>
          <Calendar value={filled ? current.slice(0, 10) : null} onValueChange={pick} onClose={close} min={min} max={max} isDateDisabled={isDateDisabled} accentColor={accentColor} autoFocus={fromKeyboard} className="p-0" ai={calendarHint}/>
        </Presence>
      </FloatingPortal>
    </div>);
}
function ClearButton({ onClick, disabled, ai }: {
    onClick: () => void;
    disabled: boolean;
    ai?: AiHint;
}) {
    const aiButton = useAiButton<HTMLButtonElement>({ ai: ai ?? { effect: 'update', label: 'Clear date' }, ariaLabel: 'Clear date', disabled });
    return (<button type="button" ref={aiButton.ref} {...aiButton.props} aria-label="Clear date" disabled={disabled} onClick={onClick} className={cn('flex size-5 items-center justify-center rounded-full text-[var(--ds-text-default-tertiary)] transition-[color,box-shadow] duration-150 hover:text-[var(--ds-text-default-secondary)] disabled:cursor-not-allowed', FOCUS_RING)}>
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden className="size-3.5">
        <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm2.53 8.47a.75.75 0 1 1-1.06 1.06L8 9.06l-1.47 1.47a.75.75 0 1 1-1.06-1.06L6.94 8 5.47 6.53a.75.75 0 0 1 1.06-1.06L8 6.94l1.47-1.47a.75.75 0 1 1 1.06 1.06L9.06 8l1.47 1.47Z"/>
      </svg>
    </button>);
}
export interface DateRangeValue {
    start?: string;
    end?: string;
}
export interface DateRangePreset {
    label: string;
    getRange: (today: Date) => {
        start: Date | null;
        end: Date | null;
    };
}
export const DEFAULT_DATE_RANGE_PRESETS: DateRangePreset[] = [
    { label: 'Today', getRange: today => ({ start: today, end: today }) },
    { label: 'Yesterday', getRange: today => ({ start: addDays(today, -1), end: addDays(today, -1) }) },
    { label: 'Last 7 days', getRange: today => ({ start: addDays(today, -6), end: today }) },
    { label: 'Last 30 days', getRange: today => ({ start: addDays(today, -29), end: today }) },
    { label: 'This month', getRange: today => ({ start: new Date(today.getFullYear(), today.getMonth(), 1), end: today }) },
    {
        label: 'Last month',
        getRange: today => ({ start: new Date(today.getFullYear(), today.getMonth() - 1, 1), end: new Date(today.getFullYear(), today.getMonth(), 0) }),
    },
];
export interface DateRangePickerProps {
    value: DateRangeValue;
    onValueChange?: (value: DateRangeValue) => void;
    onChange?: (value: DateRangeValue) => void;
    onClear?: () => void;
    presets?: DateRangePreset[];
    months?: 1 | 2;
    mode?: 'date' | 'datetime';
    timeStepMinutes?: number;
    defaultStartTime?: string;
    defaultEndTime?: string;
    min?: string;
    max?: string;
    newRangeOnStart?: boolean;
    maxRangeDays?: number;
    accentColor?: string;
    className?: string;
    ai?: AiHint;
}
const pad2 = (n: number) => String(n).padStart(2, '0');
function parseRangeTime(value: string | undefined, fallback: string) {
    if (!value)
        return fallback;
    return value.match(/[T\s](\d{2}:\d{2})(?::\d{2})?/)?.[1] ?? fallback;
}
function normalizeTime(time: string) {
    if (/^\d{2}:\d{2}:\d{2}$/.test(time))
        return time;
    if (/^\d{2}:\d{2}$/.test(time))
        return `${time}:00`;
    return '00:00:00';
}
function serializeEdge(date: Date | null, edge: 'start' | 'end', mode: 'date' | 'datetime', time?: string) {
    if (!date)
        return undefined;
    const day = dayKey(date);
    if (mode === 'datetime')
        return `${day}T${normalizeTime(time ?? (edge === 'start' ? '00:00' : '23:59'))}`;
    return edge === 'start' ? `${day}T00:00:00` : `${day}T23:59:59`;
}
function formatSummary(date: Date | null) {
    if (!date)
        return 'Select date';
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}
function selectable(date: Date, minDate: Date | null, maxDate: Date | null) {
    const v = date.getTime();
    return !(minDate && v < minDate.getTime()) && !(maxDate && v > maxDate.getTime());
}
export function DateRangePicker({ value, onValueChange, onChange: onChangeAlias, onClear, presets = DEFAULT_DATE_RANGE_PRESETS, months = 1, mode = 'date', timeStepMinutes = 1, defaultStartTime = '00:00', defaultEndTime = '23:59', min, max, newRangeOnStart = false, maxRangeDays, accentColor, className, ai, }: DateRangePickerProps) {
    if (onChangeAlias !== undefined)
        deprecated('DateRangePicker', 'onChange', 'onValueChange');
    const onChange = onValueChange ?? onChangeAlias ?? (() => { });
    const today = useMemo(() => strip(new Date()), []);
    const controlledStart = useMemo(() => toDay(value.start), [value.start]);
    const controlledEnd = useMemo(() => toDay(value.end), [value.end]);
    const minDate = useMemo(() => toDay(min), [min]);
    const maxDate = useMemo(() => toDay(max), [max]);
    const [startDate, setStartDate] = useState<Date | null>(controlledStart);
    const [endDate, setEndDate] = useState<Date | null>(controlledEnd);
    const [startTime, setStartTime] = useState(() => parseRangeTime(value.start, defaultStartTime));
    const [endTime, setEndTime] = useState(() => parseRangeTime(value.end, defaultEndTime));
    const [hovered, setHovered] = useState<Date | null>(null);
    const [selecting, setSelecting] = useState<'start' | 'end'>(controlledStart && !controlledEnd ? 'end' : 'start');
    const nav = useCalendarNav(controlledStart ?? controlledEnd ?? today, months, false);
    const valueKey = `${value.start ?? ''}|${value.end ?? ''}|${defaultStartTime}|${defaultEndTime}`;
    const [seenKey, setSeenKey] = useState(valueKey);
    if (valueKey !== seenKey) {
        setSeenKey(valueKey);
        setStartDate(controlledStart);
        setEndDate(controlledEnd);
        setStartTime(parseRangeTime(value.start, defaultStartTime));
        setEndTime(parseRangeTime(value.end, defaultEndTime));
        setHovered(null);
        setSelecting(controlledStart && !controlledEnd ? 'end' : 'start');
        nav.goTo(controlledStart ?? controlledEnd ?? today);
    }
    const emit = (s: Date | null, e: Date | null, st = startTime, et = endTime) => onChange({ start: serializeEdge(s, 'start', mode, st), end: serializeEdge(e, 'end', mode, et) });
    const keepOrder = (s: Date | null, e: Date | null, st: string, et: string) => {
        if (mode === 'datetime' && s && e && sameDay(s, e) && st > et) {
            setEndTime(st);
            return st;
        }
        return et;
    };
    const handleDay = (date: Date) => {
        if (selecting === 'start') {
            const nextEnd = !newRangeOnStart && endDate && date.getTime() <= endDate.getTime() ? endDate : null;
            const et = keepOrder(date, nextEnd, startTime, endTime);
            setStartDate(date);
            setEndDate(nextEnd);
            setHovered(null);
            setSelecting('end');
            emit(date, nextEnd, startTime, et);
            return;
        }
        if (!startDate) {
            setStartDate(date);
            setEndDate(null);
            setHovered(null);
            setSelecting('end');
            emit(date, null);
            return;
        }
        const [s, e] = orderEdges(startDate, date) as [
            Date,
            Date
        ];
        const et = keepOrder(s, e, startTime, endTime);
        setStartDate(s);
        setEndDate(e);
        setHovered(null);
        setSelecting('start');
        emit(s, e, startTime, et);
    };
    const handlePreset = (preset: DateRangePreset) => {
        const { start, end } = preset.getRange(today);
        const s = start ? strip(start) : null;
        const e = end ? strip(end) : null;
        setStartDate(s);
        setEndDate(e);
        setStartTime(defaultStartTime);
        setEndTime(defaultEndTime);
        setHovered(null);
        setSelecting('start');
        nav.goTo(s ?? e ?? today);
        emit(s, e, defaultStartTime, defaultEndTime);
    };
    const handleClear = () => {
        setStartDate(null);
        setEndDate(null);
        setStartTime(defaultStartTime);
        setEndTime(defaultEndTime);
        setHovered(null);
        setSelecting('start');
        onClear?.();
    };
    const handleStartTime = (next: string) => {
        let et = endTime;
        if (mode === 'datetime' && startDate && endDate && sameDay(startDate, endDate) && next > endTime) {
            et = next;
            setEndTime(et);
        }
        setStartTime(next);
        emit(startDate, endDate, next, et);
    };
    const handleEndTime = (next: string) => {
        let st = startTime;
        if (mode === 'datetime' && startDate && endDate && sameDay(startDate, endDate) && next < startTime) {
            st = next;
            setStartTime(st);
        }
        setEndTime(next);
        emit(startDate, endDate, st, next);
    };
    const endWindow = maxRangeDays && selecting === 'end' && startDate ? maxRangeDays - 1 : null;
    const windowMin = endWindow != null && startDate ? addDays(startDate, -endWindow) : null;
    const windowMax = endWindow != null && startDate ? addDays(startDate, endWindow) : null;
    const lowest = windowMin && (!minDate || windowMin > minDate) ? windowMin : minDate;
    const highest = windowMax && (!maxDate || windowMax < maxDate) ? windowMax : maxDate;
    const pickRange = (from: Date, to: Date) => {
        if (!selectable(from, minDate, maxDate) || !selectable(to, minDate, maxDate))
            return;
        const [s, e] = orderEdges(from, to) as [
            Date,
            Date
        ];
        if (maxRangeDays && addDays(s, maxRangeDays - 1).getTime() < e.getTime())
            return;
        const et = keepOrder(s, e, startTime, endTime);
        setStartDate(s);
        setEndDate(e);
        setHovered(null);
        setSelecting('start');
        nav.goTo(s);
        emit(s, e, startTime, et);
    };
    const pickEffect = ai ? ai.effect ?? 'view' : 'view';
    const presetLabels = presets.map(p => p.label);
    const aiBinding = useAiPrimitive<HTMLDivElement>({
        primitive: 'select',
        type: 'date-range-picker',
        label: 'Date range',
        state: {
            ...(startDate ? { from: dateValue(dayKey(startDate)) } : {}),
            ...(endDate ? { to: dateValue(dayKey(endDate)) } : {}),
        },
        affordances: [
            affordance({
                name: 'select-range',
                kind: 'invoke',
                effect: pickEffect,
                description: 'Pick a date range',
                params: { type: 'object', properties: { from: DAY_PARAM, to: DAY_PARAM }, required: ['from', 'to'] },
            }),
            ...(presets.length > 0
                ? [
                    affordance({
                        name: 'preset',
                        kind: 'invoke',
                        effect: pickEffect,
                        description: 'Pick a preset range',
                        params: { type: 'object', properties: { value: { type: 'string', enum: presetLabels } }, required: ['value'] },
                    }),
                ]
                : []),
            ...(onClear ? [affordance({ name: 'clear', kind: 'invoke', effect: 'update', description: 'Clear the range' })] : []),
        ],
        onInvoke: selectHandler(presets, p => p, handlePreset, (name, args) => {
            if (name === 'clear')
                return handleClear();
            if (name === 'select-range') {
                const from = readDayArg(args, 'from');
                const to = readDayArg(args, 'to');
                if (from && to)
                    pickRange(parseDateLocal(from), parseDateLocal(to));
            }
        }, 'preset'),
    }, ai);
    const rootRef = useMergedRef(nav.rootRef, aiRef(aiBinding));
    const previewEnd = endDate ?? (selecting === 'end' ? hovered : null);
    const [lo, hi] = orderEdges(startDate, previewEnd);
    const dayState = (d: Date): DayState => {
        const v = d.getTime();
        return {
            disabled: !selectable(d, lowest, highest),
            selected: false,
            isStart: sameDay(d, lo),
            isEnd: sameDay(d, hi),
            inRange: !!lo && !!hi && v > lo.getTime() && v < hi.getTime(),
            spans: !!lo && !!hi,
            today: sameDay(d, today),
        };
    };
    const onGridKey = (e: ReactKeyboardEvent) => {
        const next = keyTarget(e, nav.focusDay);
        if (!next)
            return;
        e.preventDefault();
        nav.moveFocus(next);
    };
    const timeHint = (edge: string): AiHint => (ai === false ? false : { label: `${(ai && ai.label) || 'Date range'}: ${edge} time`, effect: pickEffect });
    const hint = selecting === 'start' ? (startDate && endDate ? 'Pick a day to start a new range' : 'Pick a start day') : 'Now pick an end day';
    return (<div ref={rootRef} {...aiAnchor(aiBinding.props)} data-ds-component="DateRangePicker" className={cn('flex flex-col gap-3', className)} style={accentVar(accentColor)}>
      <div className="grid grid-cols-2 gap-2">
        {([
            { key: 'start', label: 'From', date: startDate, time: startTime, onTime: handleStartTime },
            { key: 'end', label: 'To', date: endDate, time: endTime, onTime: handleEndTime },
        ] as const).map(edge => {
            const active = selecting === edge.key;
            return (<div key={edge.key} className={cn('flex min-w-0 flex-col gap-2 rounded-[14px] border bg-[var(--sys-surface)] p-3 transition-[border-color,box-shadow] duration-150', active
                    ? 'border-[color:var(--ds-stroke-indigo-solid-primary)] [box-shadow:var(--ds-shadow-focus-primary)]'
                    : 'border-[color:var(--sys-border)] [box-shadow:var(--sys-shadow-card)]')}>
              <button type="button" aria-pressed={active} data-ai-skip="edge focus: select-range sets both days" onClick={() => setSelecting(edge.key)} className={cn('flex flex-col items-start gap-1 rounded-[10px] p-1 text-left transition-[background-color,box-shadow] duration-150 hover:bg-[var(--ds-bg-states-gray-accent-default)]', FOCUS_RING)}>
                <span className="text-[11px] font-medium text-[var(--ds-text-default-tertiary)]">{edge.label}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <CalendarGlyph className="size-3.5 shrink-0 text-[var(--ds-text-default-tertiary)]"/>
                  <Swap id={edge.date ? dayKey(edge.date) : 'none'} className={cn('truncate text-[13px] font-medium leading-[18px]', edge.date ? 'text-[var(--ds-text-default-primary)]' : 'text-[var(--ds-text-default-tertiary)]')}>
                    {formatSummary(edge.date)}
                  </Swap>
                </span>
              </button>
              {mode === 'datetime' && (<TimeField value={edge.time} onChange={edge.onTime} stepMinutes={timeStepMinutes} label={`${edge.label} time`} ai={timeHint(edge.label)}/>)}
            </div>);
        })}
      </div>

      {presets.length > 0 && (<div className="flex flex-wrap gap-2">
          {presets.map(preset => (<button key={preset.label} type="button" data-ai-skip="carried by the range picker (preset)" onClick={() => handlePreset(preset)} className={cn('rounded-full border border-[color:var(--sys-border)] bg-[var(--sys-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--ds-text-default-secondary)] transition-[background-color,color,box-shadow] duration-150 hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-[var(--ds-text-default-primary)] active:scale-[0.97]', FOCUS_RING)}>
              {preset.label}
            </button>))}
        </div>)}

      <div className={cn('grid gap-3', months === 2 ? 'md-layout:grid-cols-2' : 'grid-cols-1')}>
        {Array.from({ length: months }, (_, i) => {
            const month = addMonths(nav.view, i);
            return (<div key={i} className="flex flex-col rounded-[18px] border border-[color:var(--sys-border)] bg-[var(--sys-surface)] p-3 [box-shadow:var(--sys-shadow-card)]">
              <div className="mb-3 flex items-center justify-between">
                <NavButton label="Previous month" round hidden={months === 2 && i !== 0} onClick={() => nav.shift(-1)}>
                  <Chevron dir="left" className="size-3"/>
                </NavButton>
                <span className="text-[14px] font-semibold leading-5 text-[var(--ds-text-default-primary)]">
                  <SlideSwap id={dayKey(month)} direction={nav.direction}>
                    {MONTHS[month.getMonth()]} {month.getFullYear()}
                  </SlideSwap>
                </span>
                <NavButton label="Next month" round hidden={months === 2 && i !== months - 1} onClick={() => nav.shift(1)}>
                  <Chevron dir="right" className="size-3"/>
                </NavButton>
              </div>
              <SlideBlock id={dayKey(month)} direction={nav.direction}>
                <MonthGrid month={month} look="dot" tabDay={nav.tabDay} dayState={dayState} onPick={handleDay} onFocusDay={d => {
                    nav.setFocusDay(d);
                    if (selecting === 'end')
                        setHovered(d);
                }} onHover={setHovered} onKeyDown={onGridKey}/>
              </SlideBlock>
            </div>);
        })}
      </div>

      <div className="flex min-h-8 items-center justify-between gap-3">
        <span className="text-[12px] font-medium leading-[18px] text-[var(--ds-text-default-tertiary)]">
          <Swap id={hint}>{hint}</Swap>
        </span>
        {onClear && (<Presence show={!!(startDate || endDate)} preset="grow" className="flex">
            <Button ai={false} intent="ghostGray" size="sm" shape="pill" iconLeft={<ResetGlyph />} onClick={handleClear}>
              Clear
            </Button>
          </Presence>)}
      </div>
    </div>);
}
function TimeField({ value, onChange, stepMinutes, label, ai }: {
    value: string;
    onChange: (next: string) => void;
    stepMinutes: number;
    label: string;
    ai: AiHint;
}) {
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    const hourRef = useRef<HTMLDivElement>(null);
    const minuteRef = useRef<HTMLDivElement>(null);
    const { floatingRef, setFloating, style, placement } = useFloating(anchor, open, { matchWidth: true, offset: 4 });
    const close = useCallback(() => {
        const inside = !!floatingRef.current?.contains(document.activeElement);
        setOpen(false);
        if (inside)
            anchor.current?.focus();
    }, [floatingRef]);
    useDismiss(open, close, useMemo(() => [anchor, floatingRef], [floatingRef]));
    const [hh, mm] = value.split(':');
    const hour = Number(hh);
    const minute = Number(mm);
    const step = Math.max(1, Math.min(60, Math.round(stepMinutes)));
    const minutes = useMemo(() => {
        const list: number[] = [];
        for (let m = 0; m < 60; m += step)
            list.push(m);
        if (!list.includes(minute) && Number.isInteger(minute))
            list.push(minute);
        return list.sort((a, b) => a - b);
    }, [step, minute]);
    useEffect(() => {
        if (!open)
            return;
        for (const col of [hourRef.current, minuteRef.current]) {
            const el = col?.querySelector<HTMLElement>('[data-selected="true"]');
            if (col && el)
                col.scrollTop = el.offsetTop - col.clientHeight / 2 + el.offsetHeight / 2;
        }
    }, [open]);
    const pick = (h: number, m: number) => onChange(`${pad2(h)}:${pad2(m)}`);
    const aiBinding = useAiPrimitive<HTMLButtonElement>({
        primitive: 'select',
        type: 'time-field',
        label,
        value: `${pad2(hour)}:${pad2(minute)}`,
        open,
        affordances: [
            affordance({
                name: 'set',
                kind: 'invoke',
                effect: ai ? ai.effect ?? 'view' : 'view',
                description: 'Set the time',
                params: {
                    type: 'object',
                    properties: { value: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$', description: 'HH:MM, 24-hour' } },
                    required: ['value'],
                },
            }),
        ],
        onInvoke: (name, args) => {
            const next = typeof args?.value === 'string' ? args.value : '';
            if (name === 'set' && /^([01]\d|2[0-3]):[0-5]\d$/.test(next))
                onChange(next);
        },
    }, ai);
    const triggerRef = useMergedRef(anchor, aiRef(aiBinding));
    const column = (ref: React.RefObject<HTMLDivElement | null>, items: number[], selected: number, onPick: (n: number) => void, name: string) => (<div className="flex min-w-0 flex-1 flex-col">
      <span className="px-1 pb-1 text-[10px] font-medium text-[var(--ds-text-default-tertiary)]">{name}</span>
      <div ref={ref} role="listbox" aria-label={name} className="relative max-h-40 overflow-y-auto pr-0.5">
        {items.map(n => {
            const sel = n === selected;
            return (<button key={n} type="button" role="option" aria-selected={sel} data-selected={sel ? 'true' : undefined} data-ai-skip="carried by the time field (set)" onClick={() => onPick(n)} className={cn('flex h-8 w-full items-center justify-center rounded-[10px] text-[13px] tabular-nums transition-[background-color,color,box-shadow] duration-150', FOCUS_RING, sel
                    ? 'bg-[var(--cal-accent)] font-semibold text-[var(--ds-text-oncolor-primary)]'
                    : 'font-medium text-[var(--ds-text-default-primary)] hover:bg-[var(--ds-bg-states-gray-accent-default)]')}>
              {pad2(n)}
            </button>);
        })}
      </div>
    </div>);
    const shortcut = (text: string, h: number, m: number) => (<button type="button" data-ai-skip="carried by the time field (set)" onClick={() => {
            pick(h, m);
            close();
        }} className={cn('rounded-full border border-[color:var(--sys-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ds-text-default-secondary)] transition-[background-color,box-shadow] duration-150 hover:bg-[var(--ds-bg-states-gray-accent-default)]', FOCUS_RING)}>
      {text}
    </button>);
    return (<>
      <button ref={triggerRef} {...aiAnchor(aiBinding.props)} onFocus={withAiFocus(undefined, aiBinding.props)} type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)} className={cn('flex w-full items-center justify-between gap-2 rounded-[10px] border bg-[var(--sys-surface)] px-3 py-2 outline-none transition-[border-color,box-shadow,background-color] duration-150', open
            ? 'border-[color:var(--ds-stroke-indigo-solid-primary)] [box-shadow:var(--ds-shadow-focus-primary)]'
            : 'border-[color:var(--sys-border)] [box-shadow:var(--sys-shadow-card)] hover:[box-shadow:var(--sys-shadow-card)]', 'focus-visible:border-[color:var(--ds-stroke-indigo-solid-primary)] focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]')}>
        <span className="flex items-center gap-2">
          <ClockGlyph className="size-[13px] text-[var(--ds-text-default-tertiary)]"/>
          <span className="text-[13px] font-medium tabular-nums text-[var(--ds-text-default-primary)]">
            {pad2(hour)}:{pad2(minute)}
          </span>
        </span>
        <Chevron dir="down" className={cn('size-[11px] text-[var(--ds-text-default-tertiary)] transition-transform duration-200', open && 'rotate-180')}/>
      </button>
      <FloatingPortal>
        <Presence show={open} preset="pop" side={placement} ref={setFloating} role="dialog" aria-label={label} className={cn(LIST_PANEL, 'flex flex-col gap-2 overflow-visible p-2')} style={{ ...style, zIndex: Z.popover }}>
          <div className="flex gap-1">
            {column(hourRef, Array.from({ length: 24 }, (_, i) => i), hour, h => pick(h, minute), 'Hour')}
            {column(minuteRef, minutes, minute, m => pick(hour, m), 'Min')}
          </div>
          <div className="flex flex-wrap gap-1">
            {shortcut('Start of day', 0, 0)}
            {shortcut('End of day', 23, 59)}
          </div>
        </Presence>
      </FloatingPortal>
    </>);
}
export interface PeriodSelectProps {
    placeholder: string;
    value: number | null;
    options: {
        value: number;
        label: string;
    }[];
    onValueChange?: (value: number | null) => void;
    onChange?: (value: number | null) => void;
    disabled?: boolean;
    clearLabel: string;
    ai?: AiHint;
}
export function PeriodSelect({ placeholder, value, options, onValueChange, onChange: onChangeAlias, disabled, clearLabel, ai }: PeriodSelectProps) {
    if (onChangeAlias !== undefined)
        deprecated('PeriodSelect', 'onChange', 'onValueChange');
    const onChange = onValueChange ?? onChangeAlias ?? (() => { });
    const [open, setOpen] = useState(false);
    const [fromKeyboard, setFromKeyboard] = useState(false);
    const anchor = useRef<HTMLButtonElement>(null);
    const listId = useId();
    const { floatingRef, setFloating, style, placement } = useFloating(anchor, open, { matchWidth: true, offset: 4 });
    const close = useCallback(() => {
        const inside = !!floatingRef.current?.contains(document.activeElement);
        setOpen(false);
        if (inside)
            anchor.current?.focus();
    }, [floatingRef]);
    useDismiss(open, close, useMemo(() => [anchor, floatingRef], [floatingRef]));
    useEffect(() => {
        if (!open)
            return;
        const list = floatingRef.current;
        const sel = list?.querySelector<HTMLElement>('[aria-selected="true"]');
        if (list && sel)
            list.scrollTop = sel.offsetTop - list.clientHeight / 2 + sel.offsetHeight / 2;
        if (fromKeyboard)
            (sel ?? list?.querySelector<HTMLElement>('[role="option"]'))?.focus({ preventScroll: true });
    }, [open]);
    const selected = options.find(o => o.value === value) ?? null;
    const entries: {
        value: number | null;
        label: string;
    }[] = [{ value: null, label: clearLabel }, ...options];
    const entryLabels = entries.map(e => e.label);
    const choose = (next: number | null) => {
        onChange(next);
        close();
    };
    const aiBinding = useAiPrimitive<HTMLButtonElement>({
        primitive: 'select',
        label: placeholder,
        disabled,
        value: selected ? selected.label : clearLabel,
        options: entryLabels,
        affordances: [selectAffordance(entryLabels, ai)],
        onInvoke: selectHandler(entries, e => ({ label: e.label, value: e.value ?? undefined }), e => {
            if (disabled)
                return;
            onChange(e.value);
            setOpen(false);
        }),
    }, ai);
    const triggerRef = useMergedRef(anchor, aiRef(aiBinding));
    const onListKey = (e: ReactKeyboardEvent) => {
        const list = Array.from(floatingRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []);
        const i = list.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            list[Math.min(list.length - 1, i + 1)]?.focus();
        }
        else if (e.key === 'ArrowUp') {
            e.preventDefault();
            list[Math.max(0, i - 1)]?.focus();
        }
    };
    const row = 'flex w-full items-center justify-between gap-2 rounded-[var(--ds-radius-lg)] px-3 py-1.5 text-left ds-text-p-sm outline-none transition-colors duration-100 hover:bg-[var(--ds-bg-states-gray-accent-default)] focus-visible:bg-[var(--ds-bg-states-gray-accent-hover)]';
    return (<div className="relative min-w-0 flex-1">
      <button ref={triggerRef} {...aiAnchor(aiBinding.props)} onFocus={withAiFocus(undefined, aiBinding.props)} type="button" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-label={selected ? `${placeholder}: ${selected.label}` : placeholder} onClick={e => {
            setFromKeyboard(e.detail === 0);
            setOpen(o => !o);
        }} onKeyDown={e => {
            if (!open && e.key === 'ArrowDown') {
                e.preventDefault();
                setFromKeyboard(true);
                setOpen(true);
            }
        }} className={cn('flex w-full items-center justify-between gap-2 rounded-2xl border bg-[var(--sys-surface)] px-3 py-2 text-left transition-[border-color,box-shadow,background-color,opacity] duration-150', FOCUS_RING, open ? 'border-[color:var(--ds-stroke-indigo-solid-primary)] [box-shadow:var(--ds-shadow-focus-primary)]' : 'border-[color:var(--sys-border)]', disabled ? 'cursor-not-allowed opacity-50' : !open && 'hover:[box-shadow:var(--sys-shadow-card)]')}>
        <span className={cn('ds-text-p-sm truncate', selected ? 'text-[var(--ds-text-default-primary)]' : 'text-[var(--ds-text-default-tertiary)]')}>
          <Swap id={selected ? selected.label : '__placeholder'}>{selected ? selected.label : placeholder}</Swap>
        </span>
        <Chevron dir="down" className={cn('size-3 shrink-0 text-[var(--ds-text-default-tertiary)] transition-transform duration-200', open && 'rotate-180')}/>
      </button>
      <FloatingPortal>
        <Presence show={open} preset="pop" side={placement} ref={setFloating} id={listId} role="listbox" aria-label={placeholder} className={cn(LIST_PANEL, 'relative max-h-56')} style={{ ...style, zIndex: Z.popover }} onKeyDown={onListKey}>
          <button type="button" role="option" aria-selected={value == null} data-ai-skip="carried by the period select (select)" onClick={() => choose(null)} className={cn(row, 'text-[var(--ds-text-default-tertiary)]')}>
            {clearLabel}
          </button>
          {options.map(o => (<button key={o.value} type="button" role="option" aria-selected={o.value === value} data-ai-skip="carried by the period select (select)" onClick={() => choose(o.value)} className={cn(row, o.value === value ? 'font-medium text-[var(--ds-text-default-primary)]' : 'text-[var(--ds-text-default-secondary)]')}>
              <span className="truncate">{o.label}</span>
              {o.value === value && <CheckGlyph />}
            </button>))}
        </Presence>
      </FloatingPortal>
    </div>);
}
export interface DatePeriodSelectsProps {
    dateFrom: string | null;
    dateTo: string | null;
    onValueChange?: (next: {
        dateFrom: string | null;
        dateTo: string | null;
    }) => void;
    onChange?: (next: {
        dateFrom: string | null;
        dateTo: string | null;
    }) => void;
    className?: string;
    ai?: AiHint;
}
export function DatePeriodSelects({ dateFrom, dateTo, onValueChange, onChange: onChangeAlias, className, ai }: DatePeriodSelectsProps) {
    if (onChangeAlias !== undefined)
        deprecated('DatePeriodSelects', 'onChange', 'onValueChange');
    const onChange = onValueChange ?? onChangeAlias ?? (() => { });
    const levelHint = (level: string): AiHint | undefined => ai === false ? false : ai?.label ? { ...ai, id: undefined, label: `${ai.label}: ${level}` } : ai ? { ...ai, id: undefined } : undefined;
    const period = rangeToPeriod(dateFrom, dateTo);
    const year = period?.year ?? null;
    const month = period?.month ?? null;
    const day = period?.day ?? null;
    const apply = (next: {
        year: number | null;
        month: number | null;
        day: number | null;
    }) => {
        if (next.year == null) {
            onChange({ dateFrom: null, dateTo: null });
            return;
        }
        const clampedDay = next.month != null && next.day != null ? Math.min(next.day, daysInMonth(next.year, next.month)) : null;
        const p: DatePeriod = { year: next.year, month: next.month, day: clampedDay };
        onChange(periodToRange(p));
    };
    return (<div data-ds-component="DatePeriodSelects" className={cn('flex w-full gap-2', className)}>
      <PeriodSelect placeholder="Year" clearLabel="Any year" ai={levelHint('Year')} value={year} options={periodYearOptions(year).map(y => ({ value: y, label: String(y) }))} onValueChange={y => apply({ year: y, month: y == null ? null : month, day: y == null ? null : day })}/>
      <PeriodSelect placeholder="Month" clearLabel="Whole year" ai={levelHint('Month')} value={month} disabled={year == null} options={MONTH_LABELS.map((label, i) => ({ value: i + 1, label }))} onValueChange={m => apply({ year, month: m, day: m == null ? null : day })}/>
      <PeriodSelect placeholder="Day" clearLabel="Whole month" ai={levelHint('Day')} value={day} disabled={year == null || month == null} options={year != null && month != null ? Array.from({ length: daysInMonth(year, month) }, (_, i) => ({ value: i + 1, label: String(i + 1) })) : []} onValueChange={d => apply({ year, month, day: d })}/>
    </div>);
}
