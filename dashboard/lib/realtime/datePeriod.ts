// Calendar-period date filter (year → month → day) for the Chats list.
//
// The list's only date axis is the BE `dateFrom`/`dateTo` pair (ISO_LOCAL_DATE_TIME, inclusive on
// both ends, applied to session.created_at OR updated_at — SessionsListService.parseDate +
// ProjectSessionSpecification.hasDateRange). A
// "period" is NOT a new filter field: picking 2026 / Sep / 17 simply writes the period's bounds into
// that pair, so URL/sessionStorage persistence, the active-filter pill, the overlay pause and the
// custom-range calendar all keep working off the one source of truth. The inverse (rangeToPeriod)
// recognises a range that is exactly a whole year/month/day so the selects reflect it after a
// reload or a calendar click; anything else is a custom range and the selects show placeholders.

export type DatePeriod = {
  year: number;
  month: number | null; // 1..12
  day: number | null; // 1..daysInMonth
};

// Widgera's earliest sessions — the year dropdown's floor. Older data is still reachable via the
// calendar (a custom range); the dropdown just doesn't list years nobody has sessions in.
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
  // Day 0 of the next month = last day of this month (month is 1-based here, 0-based in Date).
  return new Date(year, month, 0).getDate();
}

const pad = (n: number) => String(n).padStart(2, '0');

// Both bounds as wall-clock strings (no zone suffix), matching what DateRangePicker emits and what the
// BE parses; the end bound is the last second of the period so the BE's inclusive `<=` keeps it.
export function periodToRange(p: DatePeriod): { dateFrom: string; dateTo: string } {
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

type Bound = { y: number; m: number; d: number; time: string };

function parseBound(value: string | null | undefined): Bound | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2}))?)?/);
  if (!match) return null;
  return {
    y: Number(match[1]),
    m: Number(match[2]),
    d: Number(match[3]),
    time: `${match[4] ?? '00:00'}:${match[5] ?? '00'}`,
  };
}

// Whole-period recognition. The start must be midnight and the end must be the day's last minute
// (23:59 or 23:59:59 — DateRangePicker's datetime mode serializes a "23:59" end as 23:59:00), so a
// range with any hand-edited time is a custom range and the selects show no period.
export function rangeToPeriod(
  dateFrom: string | null | undefined,
  dateTo: string | null | undefined,
): DatePeriod | null {
  const from = parseBound(dateFrom);
  const to = parseBound(dateTo);
  if (!from || !to) return null;
  if (from.time !== '00:00:00') return null;
  if (to.time !== '23:59:59' && to.time !== '23:59:00') return null;
  if (from.y !== to.y) return null;

  if (from.m === to.m && from.d === to.d) return { year: from.y, month: from.m, day: from.d };
  if (from.m === to.m && from.d === 1 && to.d === daysInMonth(from.y, from.m)) {
    return { year: from.y, month: from.m, day: null };
  }
  if (from.m === 1 && from.d === 1 && to.m === 12 && to.d === 31) {
    return { year: from.y, month: null, day: null };
  }
  return null;
}

// "2026" / "Sep 2026" / "17 Sep 2026" — the active-filter pill text for a recognised period.
export function formatPeriodLabel(p: DatePeriod): string {
  if (p.month == null) return String(p.year);
  const mon = MONTH_LABELS[p.month - 1].slice(0, 3);
  if (p.day == null) return `${mon} ${p.year}`;
  return `${p.day} ${mon} ${p.year}`;
}

// Year options for the picker: current year down to the floor, plus the selected year when it sits
// outside that window (a bookmarked URL from an older year must still render its selection).
export function periodYearOptions(selectedYear: number | null, now: Date = new Date()): number[] {
  const current = now.getFullYear();
  const floor = Math.min(PERIOD_YEAR_FLOOR, selectedYear ?? PERIOD_YEAR_FLOOR);
  const top = Math.max(current, selectedYear ?? current);
  const years: number[] = [];
  for (let y = top; y >= floor; y--) years.push(y);
  return years;
}
