'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { useAiButton } from '@/components/ui/aiShell';
import { EASE_OUT } from '../motion';
import { FloatingPortal } from '../floating';
import { Z } from '../Layers/z';

/*
  Charts on the system's fixed series colours (--chart-series-1…5, validated light and dark in app/globals.css).
  Every chart: one axis, thin marks with 4px rounded data ends on the baseline, a 2px gap between stacked parts,
  a legend for two or more series, a hover/focus readout, and a table for screen readers. Colour follows the
  series' position in `series`, never its rank, so a filter that drops a series does not repaint the others.
*/

export const SERIES_COLORS = ['var(--chart-series-1)', 'var(--chart-series-2)', 'var(--chart-series-3)', 'var(--chart-series-4)', 'var(--chart-series-5)'] as const;

export interface ChartSeries {
  id: string;
  label: string;
  /** Index into the fixed series colours; defaults to the series' position. */
  color?: number;
}

export interface BarPoint {
  key: string;
  /** Under the bar (thinned when crowded). */
  label: string;
  /** The readout's heading; defaults to `label`. */
  title?: string;
  /** One value per series, in `series` order. */
  values: number[];
  /** Extra readout lines ("Handed over 12%"). */
  extra?: { label: string; value: string }[];
}

export interface BarChartProps {
  /** What the chart shows ("Conversations by day"): the screen-reader name and the table caption. */
  label: string;
  series: ChartSeries[];
  points: BarPoint[];
  /** Plot height in px (axis labels add 20). */
  height?: number;
  format?: (v: number) => string;
  /** The most x-axis labels shown; others are thinned out evenly. Fewer show when the chart is too narrow for them (about 56px each). */
  maxLabels?: number;
  /** Shows the total of a stacked bar in the readout. */
  totalLabel?: string;
  onSelect?: (point: BarPoint) => void;
  className?: string;
}

const fmt = new Intl.NumberFormat('en-US');
const defaultFormat = (v: number) => fmt.format(Math.round(v * 10) / 10);

/** A round axis top: 1, 2, 2.5 or 5 times a power of ten, at or above the largest value. */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find(m => m * p >= v) ?? 10) * p;
}

export function ChartLegend({ series, className }: { series: ChartSeries[]; className?: string }) {
  if (series.length < 2) return null;
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-4 gap-y-1', className)} aria-hidden>
      {series.map((s, i) => (
        <li key={s.id} className="ds-text-p-xs flex items-center gap-1.5 text-text-secondary">
          <span className="size-2.5 rounded-[3px]" style={{ background: SERIES_COLORS[(s.color ?? i) % SERIES_COLORS.length] }} />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Bars over time or categories, one value or several stacked. Hover, focus or the arrow keys read a bar out; the
 * readout lists each series, the total and any extra lines the point carries.
 */
export function BarChart({ label, series, points, height = 160, format = defaultFormat, maxLabels = 8, totalLabel = 'Total', onSelect, className }: BarChartProps) {
  const reduced = useReducedMotion() ?? false;
  const tableId = useId();
  const [active, setActive] = useState<number | null>(null);
  const totals = useMemo(() => points.map(p => p.values.reduce((a, b) => a + b, 0)), [points]);
  const top = niceMax(Math.max(0, ...totals));
  const ticks = [top, top / 2, 0];
  // Labels are thinned to what fits: the asked maximum, or one per ~56px of the axis, whichever is fewer.
  const axis = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(maxLabels);
  useEffect(() => {
    const el = axis.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setFit(Math.max(2, Math.floor(e.contentRect.width / 56))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const step = Math.max(1, Math.ceil(points.length / Math.min(maxLabels, fit)));
  const stacked = series.length > 1;

  // The reading floats over the page, centred above the hovered column's bar, so no panel clips it.
  const bars = useRef<(HTMLDivElement | null)[]>([]);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const activate = (i: number | null) => {
    setActive(i);
    const el = i != null ? bars.current[i] : null;
    const r = el?.getBoundingClientRect();
    setSpot(r ? { x: r.left + r.width / 2, y: r.top } : null);
  };

  const onKey = (e: KeyboardEvent) => {
    if (points.length === 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const d = e.key === 'ArrowRight' ? 1 : -1;
      activate(active == null ? (d > 0 ? 0 : points.length - 1) : Math.min(points.length - 1, Math.max(0, active + d)));
    } else if ((e.key === 'Enter' || e.key === ' ') && active != null && onSelect) {
      e.preventDefault();
      onSelect(points[active]);
    } else if (e.key === 'Escape') activate(null);
  };

  const shown = active != null ? points[active] : null;
  return (
    <div data-ds-component="BarChart" className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div
        role="img"
        aria-label={label}
        aria-describedby={tableId}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => activate(null)}
        className="relative flex min-w-0 rounded-xl outline-none focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]"
      >
        {/* y axis */}
        <div className="relative w-10 shrink-0" style={{ height }} aria-hidden>
          {ticks.map(t => (
            <span key={`tick-${t}`} className="ds-text-p-xs absolute right-2 -translate-y-1/2 tabular-nums text-text-tertiary" style={{ top: `${(1 - t / top) * 100}%` }}>
              {format(t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="relative" style={{ height }} onPointerLeave={() => activate(null)}>
            {ticks.map(t => (
              <span key={`grid-${t}`} aria-hidden className={cn('absolute inset-x-0 h-px', t === 0 ? 'bg-stroke-secondary' : 'bg-stroke-tertiary')} style={{ top: `${(1 - t / top) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex items-end gap-[2px]">
              {points.map((p, i) => {
                const total = totals[i];
                return (
                  <div
                    key={p.key}
                    onPointerEnter={() => activate(i)}
                    onClick={onSelect ? () => onSelect(p) : undefined}
                    className={cn('relative flex h-full min-w-0 flex-1 flex-col justify-end', onSelect && 'cursor-pointer')}
                  >
                    {/* the hover column: a wide hit area, a faint band behind the bar */}
                    <span aria-hidden className={cn('absolute inset-0 rounded-md transition-colors duration-150', active === i && 'bg-gray-fill-quaternary')} />
                    <motion.div
                      ref={el => { bars.current[i] = el; }}
                      className="relative mx-auto flex w-full max-w-7 flex-col-reverse gap-[2px]"
                      style={{ height: `${(total / top) * 100}%`, transformOrigin: 'bottom' }}
                      initial={reduced ? { opacity: 0 } : { scaleY: 0 }}
                      animate={reduced ? { opacity: 1 } : { scaleY: 1 }}
                      transition={{ duration: 0.5, ease: EASE_OUT, delay: reduced ? 0 : Math.min(i * 0.012, 0.3) }}
                    >
                      {p.values.map((v, si) =>
                        v > 0 ? (
                          <span
                            key={`${p.key}-${series[si]?.id ?? si}`}
                            className={cn('min-h-[2px] w-full', si === p.values.length - 1 || !p.values.slice(si + 1).some(x => x > 0) ? 'rounded-t-[4px]' : '', si === 0 && 'rounded-b-[2px]')}
                            style={{ flexGrow: v, flexBasis: 0, background: SERIES_COLORS[(series[si]?.color ?? si) % SERIES_COLORS.length] }}
                          />
                        ) : null
                      )}
                    </motion.div>
                  </div>
                );
              })}
            </div>
            <FloatingPortal>
              <AnimatePresence>
                {shown && spot && (
                  <motion.div
                    key="reading"
                    aria-hidden
                    initial={{ opacity: 0, y: reduced ? 0 : 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: reduced ? 0 : 4 }}
                    transition={{ duration: reduced ? 0 : 0.12 }}
                    className="pointer-events-none fixed min-w-36 rounded-2xl ds-ring bg-bg-solid-primary px-3 py-2 [box-shadow:var(--sys-shadow-raised)]"
                    style={{
                      zIndex: Z.tooltip,
                      top: Math.max(8, spot.y - 8),
                      left: `clamp(80px, ${spot.x}px, calc(100vw - 80px))`,
                      translateX: '-50%',
                      translateY: spot.y - 8 > 80 ? '-100%' : '0%',
                    }}
                  >
                <div className="ds-text-p-xs pb-1 font-semibold text-text-primary">{shown.title ?? shown.label}</div>
                  {series.map((s, si) => (
                    <div key={`read-${s.id}`} className="ds-text-p-xs flex items-center gap-2 text-text-secondary">
                      {stacked && <span className="size-2 shrink-0 rounded-[2px]" style={{ background: SERIES_COLORS[(s.color ?? si) % SERIES_COLORS.length] }} />}
                      <span className="flex-1">{s.label}</span>
                      <span className="tabular-nums text-text-primary">{format(shown.values[si] ?? 0)}</span>
                    </div>
                  ))}
                  {stacked && (
                    <div className="ds-text-p-xs flex items-center gap-2 pt-0.5 font-semibold text-text-primary">
                      <span className="flex-1">{totalLabel}</span>
                      <span className="tabular-nums">{format(totals[active!])}</span>
                    </div>
                  )}
                  {shown.extra?.map(x => (
                    <div key={`extra-${x.label}`} className="ds-text-p-xs flex items-center gap-2 text-text-secondary">
                      <span className="flex-1">{x.label}</span>
                      <span className="tabular-nums text-text-primary">{x.value}</span>
                    </div>
                  ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </FloatingPortal>
          </div>
          <div ref={axis} className="flex h-5 gap-[2px] pt-1" aria-hidden>
            {points.map((p, i) => (
              <span key={`x-${p.key}`} className="ds-text-p-xs min-w-0 flex-1 overflow-visible whitespace-nowrap text-center tabular-nums text-text-tertiary">
                {i % step === 0 ? p.label : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
      <ChartLegend series={series} className="pl-10" />
      <table id={tableId} className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Point</th>
            {series.map(s => <th key={`th-${s.id}`} scope="col">{s.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {points.map((p, i) => (
            <tr key={`tr-${p.key}`}>
              <th scope="row">{p.title ?? p.label}</th>
              {series.map((s, si) => <td key={`td-${p.key}-${s.id}`}>{format(points[i].values[si] ?? 0)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface BarListItem {
  key: string;
  label: ReactNode;
  value: number;
  /** Shown at the end instead of the formatted value ("412 · 33%"). */
  display?: string;
  /** A second line under the label. */
  detail?: ReactNode;
  /** Series colour index; defaults to the first. */
  color?: number;
}

export interface BarListProps {
  label: string;
  items: BarListItem[];
  /** Bars are scaled to this (default: the largest value). Pass the total to draw shares. */
  max?: number;
  format?: (v: number) => string;
  onSelect?: (item: BarListItem) => void;
  /** Assistant hint for the pressable rows; each row is named by its label. */
  ai?: AiHint;
  className?: string;
}

function BarRowButton({ onPress, ai, name, children }: { onPress: () => void; ai?: AiHint; name: string; children: ReactNode }) {
  const bind = useAiButton<HTMLButtonElement>({ ai: ai === false ? false : { effect: 'view', ...(ai ?? {}), label: name }, children: name });
  return (
    <button type="button" ref={bind.ref} {...bind.props} onClick={onPress}
      className="flex w-full flex-col gap-1.5 rounded-xl px-2 py-1.5 text-left outline-none transition-colors duration-150 hover:bg-gray-fill-quaternary focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]">
      {children}
    </button>
  );
}

/** Ranked rows, each a label over a thin bar with its value at the end: shares, top items, a breakdown. */
export function BarList({ label, items, max, format = defaultFormat, onSelect, ai, className }: BarListProps) {
  const reduced = useReducedMotion() ?? false;
  const top = max ?? Math.max(1, ...items.map(i => i.value));
  return (
    <ul aria-label={label} data-ds-component="BarList" className={cn('flex min-w-0 flex-col gap-1', className)}>
      {items.map((it, i) => {
        const body = (
          <>
            <span className="flex min-w-0 items-baseline gap-3">
              <span className="ds-text-p-sm min-w-0 flex-1 truncate text-text-primary">{it.label}</span>
              <span className="ds-text-p-sm shrink-0 tabular-nums text-text-secondary">{it.display ?? format(it.value)}</span>
            </span>
            <span aria-hidden className="relative block h-1.5 overflow-hidden rounded-full bg-gray-fill-quaternary">
              <motion.span
                className="absolute inset-y-0 left-0 rounded-full"
                style={{ width: `${Math.min(100, (it.value / top) * 100)}%`, background: SERIES_COLORS[(it.color ?? 0) % SERIES_COLORS.length], transformOrigin: 'left' }}
                initial={reduced ? { opacity: 0 } : { scaleX: 0 }}
                animate={reduced ? { opacity: 1 } : { scaleX: 1 }}
                transition={{ duration: 0.5, ease: EASE_OUT, delay: reduced ? 0 : i * 0.03 }}
              />
            </span>
            {it.detail && <span className="ds-text-p-xs block truncate text-text-tertiary">{it.detail}</span>}
          </>
        );
        return (
          <li key={it.key}>
            {onSelect ? (
              <BarRowButton onPress={() => onSelect(it)} ai={ai} name={typeof it.label === 'string' ? it.label : it.key}>
                {body}
              </BarRowButton>
            ) : (
              <div className="flex flex-col gap-1.5 px-2 py-1.5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
