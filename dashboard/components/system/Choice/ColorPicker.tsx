'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { Input } from '../Input/Input';
import { Slider } from '../Input/SearchField';

/*
  ColorPicker: the system's own colour picker (never the browser's). A colour wheel (hue around the
  circle, red on the right then yellow, green, cyan, blue, magenta clockwise; saturation from the
  white centre out to the rim), a Brightness slider under it, and the hex code in a field. Drag the
  handle or press on the wheel; on the keyboard the arrows turn the hue (left / right) and change
  the saturation (up / down). Every change reports the colour as `#rrggbb`.
*/

type Hsv = { h: number; s: number; v: number };

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

function hexToHsv(hex: string): Hsv | null {
  const m = /^#?([\da-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

function hsvToHex({ h, s, v }: Hsv) {
  const f = (k: number) => {
    const x = (k + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(x, 4 - x, 1));
  };
  return `#${[f(5), f(3), f(1)].map(c => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** The wheel's colours: hue clockwise from the right, white at the centre. */
const WHEEL = 'radial-gradient(circle closest-side, #fff, rgba(255,255,255,0)), conic-gradient(from 90deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)';

export interface ColorPickerProps {
  /** The colour, `#rrggbb`. */
  value: string;
  onValueChange: (color: string) => void;
  /** Its accessible name ("Accent color"). */
  label: string;
  disabled?: boolean;
  ai?: AiHint;
  /** Placement only. */
  className?: string;
}

export function ColorPicker({ value, onValueChange, label, disabled = false, className }: ColorPickerProps) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value) ?? { h: 240, s: 0.6, v: 1 });
  const [hex, setHex] = useState(value.toUpperCase());
  const wheel = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  // A colour set from outside (a swatch) moves the handle; the picker's own changes come back equal.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    const next = hexToHsv(value);
    if (!dragging && next && hsvToHex(next) !== hsvToHex(hsv)) {
      setHsv(prev => ({ ...next, h: next.s ? next.h : prev.h }));
      setHex(value.toUpperCase());
    }
  }
  const commit = (next: Hsv) => {
    setHsv(next);
    const color = hsvToHex(next);
    setHex(color.toUpperCase());
    onValueChange(color);
  };
  const fromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const box = wheel.current?.getBoundingClientRect();
    if (!box) return;
    const dx = event.clientX - (box.left + box.width / 2);
    const dy = event.clientY - (box.top + box.height / 2);
    const h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const s = clamp(Math.hypot(dx, dy) / (box.width / 2));
    commit({ ...hsv, h, s });
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 2;
    const moves: Record<string, Partial<Hsv>> = {
      ArrowRight: { h: (hsv.h + step + 360) % 360 },
      ArrowLeft: { h: (hsv.h - step + 360) % 360 },
      ArrowUp: { s: clamp(hsv.s + step / 100) },
      ArrowDown: { s: clamp(hsv.s - step / 100) },
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    commit({ ...hsv, ...move });
  };
  // The handle: at the hue's angle, the saturation's distance from the centre.
  const angle = (hsv.h * Math.PI) / 180;
  const x = 50 + Math.cos(angle) * hsv.s * 50;
  const y = 50 + Math.sin(angle) * hsv.s * 50;
  const color = hsvToHex(hsv);
  return (
    <div data-ds-component="ColorPicker" className={cn('flex min-w-0 flex-col items-center gap-4', className)}>
      <div
        ref={wheel}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(hsv.h)}
        aria-valuetext={color.toUpperCase()}
        aria-disabled={disabled || undefined}
        onPointerDown={event => {
          if (disabled) return;
          setDragging(true);
          event.currentTarget.setPointerCapture(event.pointerId);
          fromPointer(event);
        }}
        onPointerMove={event => { if (dragging) fromPointer(event); }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={disabled ? undefined : onKey}
        className={cn(
          'relative aspect-square w-full max-w-[240px] touch-none rounded-full outline-none [box-shadow:var(--sys-shadow-control)] focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]',
          disabled ? 'cursor-not-allowed opacity-50' : 'cursor-crosshair'
        )}
        // The wheel is the colour space itself, drawn from data, not a token.
        style={{ background: WHEEL }}
      >
        {/* Brightness: the wheel darkens under the handle, which shows the colour itself. */}
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full bg-generic-black" style={{ opacity: 1 - hsv.v }} />
        <span
          aria-hidden
          className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-generic-white [box-shadow:var(--sys-shadow-control)]"
          style={{ left: `${x}%`, top: `${y}%`, background: color }}
        />
      </div>
      <div className="flex w-full min-w-0 flex-col gap-3">
        <Slider size="sm" label="Brightness" min={0} max={100} step={1} value={Math.round(hsv.v * 100)} disabled={disabled}
          onValueChange={next => commit({ ...hsv, v: clamp(next / 100) })} />
        <Input layout="labelInside" label="Hex" value={hex} disabled={disabled} maxLength={7} placeholder="#6366F1"
          onChange={event => {
            const text = event.target.value.toUpperCase();
            setHex(text);
            const next = hexToHsv(text);
            if (next) { setHsv(next); onValueChange(hsvToHex(next)); }
          }} />
      </div>
    </div>
  );
}
