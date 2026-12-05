export type DatePeriod = {
    year: number;
    month: number | null;
    day: number | null;
};
export const PERIOD_YEAR_FLOOR = 2023;
export const MONTH_LABELS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
] as const;
export function daysInMonth(year: number, month: number): number {
    return new Date(year, month, 0).getDate();
}
const pad = (n: number) => String(n).padStart(2, '0');
export function periodToRange(p: DatePeriod): {
    dateFrom: string;
    dateTo: string;
} {
    const y = p.year;
    if (p.month == null) {
        return { dateFrom: `${y}-01-01T00:00:00`, dateTo: `${y}-12-31T23:59:59` };
    }
    const m = pad(p.month);
    if (p.day == null) {
        return {
            dateFrom: `${y}-${m}-01T00:00:00`,
            dateTo: `${y}-${m}-${pad(daysInMonth(y, p.month))}T23:59:59`,
        };
    }
    const d = pad(p.day);
    return { dateFrom: `${y}-${m}-${d}T00:00:00`, dateTo: `${y}-${m}-${d}T23:59:59` };
}
type Bound = {
    y: number;
    m: number;
    d: number;
    time: string;
};
function parseBound(value: string | null | undefined): Bound | null {
    if (!value)
        return null;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2}))?)?/);
    if (!match)
        return null;
    return {
        y: Number(match[1]),
        m: Number(match[2]),
        d: Number(match[3]),
        time: `${match[4] ?? '00:00'}:${match[5] ?? '00'}`,
    };
}
export function rangeToPeriod(dateFrom: string | null | undefined, dateTo: string | null | undefined): DatePeriod | null {
    const from = parseBound(dateFrom);
    const to = parseBound(dateTo);
    if (!from || !to)
        return null;
    if (from.time !== '00:00:00')
        return null;
    if (to.time !== '23:59:59' && to.time !== '23:59:00')
        return null;
    if (from.y !== to.y)
        return null;
    if (from.m === to.m && from.d === to.d)
        return { year: from.y, month: from.m, day: from.d };
    if (from.m === to.m && from.d === 1 && to.d === daysInMonth(from.y, from.m)) {
        return { year: from.y, month: from.m, day: null };
    }
    if (from.m === 1 && from.d === 1 && to.m === 12 && to.d === 31) {
        return { year: from.y, month: null, day: null };
    }
    return null;
}
export function formatPeriodLabel(p: DatePeriod): string {
    if (p.month == null)
        return String(p.year);
    const mon = MONTH_LABELS[p.month - 1].slice(0, 3);
    if (p.day == null)
        return `${mon} ${p.year}`;
    return `${p.day} ${mon} ${p.year}`;
}
export function periodYearOptions(selectedYear: number | null, now: Date = new Date()): number[] {
    const current = now.getFullYear();
    const floor = Math.min(PERIOD_YEAR_FLOOR, selectedYear ?? PERIOD_YEAR_FLOOR);
    const top = Math.max(current, selectedYear ?? current);
    const years: number[] = [];
    for (let y = top; y >= floor; y--)
        years.push(y);
    return years;
}
