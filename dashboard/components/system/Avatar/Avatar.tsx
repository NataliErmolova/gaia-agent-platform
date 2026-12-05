'use client';

import '../tokens/tokens.css';
import { useState } from 'react';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';

/**
 * design system Avatar (Figma: design system > Avatar, Type Image / AI / Icon / Initials / Number x 8 sizes,
 * optional status dot, channel mark and logo). What it shows follows what it is given: `src` -> image
 * (falls back to initials if the image fails), `name` -> initials, `icon`, `count` -> "+N", `ai` -> the
 * AI look. A display element; whatever contains it (a row, a button) is what Assistant acts on.
 */
export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl';

const PX: Record<AvatarSize, number> = { xs: 24, sm: 32, md: 40, lg: 48, xl: 56, '2xl': 64, '3xl': 72, '4xl': 88, '5xl': 96 };
const INITIALS: Record<AvatarSize, string> = {
  xs: 'ds-text-p-xs',
  sm: 'ds-text-p-sm',
  md: 'ds-text-p-md',
  lg: 'ds-text-h6',
  xl: 'ds-text-h5',
  '2xl': 'ds-text-h4',
  '3xl': 'ds-text-h2',
  '4xl': 'ds-text-h1',
  '5xl': 'ds-text-h1',
};
// Figma .badge: 6..24px; .channel: 12..40px.
const DOT: Record<AvatarSize, number> = { xs: 6, sm: 8, md: 10, lg: 12, xl: 14, '2xl': 16, '3xl': 20, '4xl': 24, '5xl': 24 };
const CHANNEL: Record<AvatarSize, number> = { xs: 12, sm: 16, md: 20, lg: 24, xl: 28, '2xl': 32, '3xl': 36, '4xl': 40, '5xl': 40 };
const ICON: Record<AvatarSize, number> = { xs: 14, sm: 16, md: 20, lg: 24, xl: 28, '2xl': 32, '3xl': 36, '4xl': 44, '5xl': 48 };

export interface AvatarProps extends HTMLAttributes<HTMLSpanElement> {
  size?: AvatarSize;
  src?: string | null;
  /** A caller-rendered face, such as a cropped portrait. The caller owns its fallback. */
  media?: ReactNode;
  /** Full name: the alt text, and the initials when there is no image. */
  name?: string;
  icon?: ReactNode;
  /** Shows "+N" (the overflow of a group). */
  count?: number;
  /** The AI look: indigo-tinted face with an indigo edge. */
  ai?: boolean;
  /**
   * Initials on a solid disc instead of the quiet white face: `true` for the brand indigo, or a
   * Tailwind bg class (`bg-orange-shades-base`). Text is white. (Review authors, the team stack.)
   */
  filled?: boolean | string;
  /** A CSS colour for the filled disc (a customer's own colour), instead of a Tailwind class. */
  fillColor?: string;
  /** Initials to show as given (two letters), instead of deriving them from `name`. */
  initials?: string;
  status?: 'online' | 'offline' | 'ai';
  /** A small mark at the top-left, e.g. the channel a contact came from (an <img> or an icon). */
  channel?: ReactNode;
  ref?: Ref<HTMLSpanElement>;
}

export function initialsOf(name?: string): string {
  if (!name) return '';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  // Georgian letters are left as they are: upper-casing them gives Mtavruli, which FiraGO does not draw.
  const up = (ch: string) => (/[\u10A0-\u10FF]/.test(ch) ? ch : ch.toUpperCase());
  return up(parts[0]?.[0] ?? '') + (parts.length > 1 ? up(parts[parts.length - 1][0]) : '');
}

export function Avatar({ size = 'md', src, media, name, icon, count, ai = false, filled, fillColor, initials, status, channel, className, style, ref, ...rest }: AvatarProps) {
  const [failedSource, setFailedSource] = useState<string>();
  const px = PX[size];
  const showImage = !!src && failedSource !== src;
  const hasFace = media != null || showImage;
  return (
    <span
      ref={ref}
      data-ds-component="Avatar"
      role={name ? 'img' : undefined}
      aria-label={name}
      className={cn('relative inline-flex shrink-0', className)}
      style={{ width: px, height: px, ...style }}
      {...rest}
    >
      <span
        style={fillColor && !hasFace ? { backgroundColor: fillColor } : undefined}
        className={cn(
          'flex size-full items-center justify-center overflow-hidden rounded-full border font-medium',
          (filled || fillColor) && !hasFace
            ? cn('border-transparent text-generic-white', typeof filled === 'string' ? filled : 'bg-primary-shades-base')
            : ai
            ? 'border-[color:var(--ds-stroke-indigo-accent-primary)] bg-[var(--ds-bg-surface-default-1)] bg-[image:linear-gradient(var(--ds-bg-surface-indigo-fill-quaternary),var(--ds-bg-surface-indigo-fill-quaternary))] text-[var(--ds-text-indigo-tertiary)]'
            : 'border-[color:var(--ds-stroke-default-accent-secondary)] bg-[var(--ds-bg-surface-default-1)] text-[var(--ds-text-default-secondary)]'
        )}
      >
        {media != null ? media : showImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src!} alt="" className="size-full object-cover" onError={() => setFailedSource(src!)} />
        ) : count !== undefined ? (
          <span className={INITIALS[size]}>+{count}</span>
        ) : icon ? (
          <span className="flex" style={{ fontSize: ICON[size] * 0.8 }}>
            <span className="flex [&_svg]:size-[1em]">{icon}</span>
          </span>
        ) : (
          <span className={INITIALS[size]}>{initials ?? initialsOf(name)}</span>
        )}
      </span>
      {status && (
        <span
          aria-label={status}
          className={cn(
            'absolute bottom-0 right-0 flex items-center justify-center rounded-full [box-shadow:0_0_0_1.6px_var(--ds-stroke-white-1)]',
            status === 'online' && 'bg-[var(--ds-bg-surface-success-solid-tertiary)]',
            status === 'offline' && 'bg-[var(--ds-bg-states-disabled-disabled)]',
            status === 'ai' && 'bg-[var(--ds-bg-surface-indigo-solid-tertiary)] text-white'
          )}
          style={{ width: DOT[size], height: DOT[size] }}
        >
          {status === 'ai' && (
            <svg viewBox="0 0 10 10" className="size-[70%]" fill="currentColor" aria-hidden>
              <path d="M5 0.5 6.1 3.9 9.5 5 6.1 6.1 5 9.5 3.9 6.1 0.5 5 3.9 3.9Z" />
            </svg>
          )}
        </span>
      )}
      {channel && (
        <span
          className="absolute flex items-center justify-center overflow-hidden rounded-full border border-[color:var(--ds-stroke-default-accent-tertiary)] bg-[var(--ds-bg-surface-default-1)] [&>img]:size-full [&>img]:object-cover [&_svg]:size-[60%]"
          style={{ width: CHANNEL[size], height: CHANNEL[size], left: -2, top: -2 }}
        >
          {channel}
        </span>
      )}
    </span>
  );
}

export interface AvatarGroupProps extends HTMLAttributes<HTMLDivElement> {
  /** Figma groups come in sm / md / lg. */
  size?: Extract<AvatarSize, 'sm' | 'md' | 'lg'>;
  members: Omit<AvatarProps, 'size'>[];
  /** Shown before the rest collapse into "+N". */
  max?: number;
  orientation?: 'horizontal' | 'vertical';
}

const OVERLAP = { sm: -12, md: -16, lg: -20 } as const;

export function AvatarGroup({ size = 'md', members, max = 6, orientation = 'horizontal', className, ...rest }: AvatarGroupProps) {
  const shown = members.slice(0, max);
  const extra = members.length - shown.length;
  const vertical = orientation === 'vertical';
  const overlap = vertical ? { marginTop: OVERLAP[size] } : { marginInlineStart: OVERLAP[size] };
  return (
    <div data-ds-component="AvatarGroup" className={cn('isolate inline-flex', vertical ? 'flex-col' : 'flex-row', className)} {...rest}>
      {shown.map((member, index) => (
        <Avatar key={index} size={size} {...member}
          style={{ ...member.style, ...(index ? overlap : undefined), zIndex: shown.length - index }} />
      ))}
      {extra > 0 && <Avatar size={size} count={extra} style={{ ...(shown.length ? overlap : undefined), zIndex: 0 }} />}
    </div>
  );
}
