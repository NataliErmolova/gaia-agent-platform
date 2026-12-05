'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { deprecated, toTone, type Tone } from '../vocabulary';

/**
 * design system inline Alert (Figma: design system > Alerts > Alert / Inline, Style With icon / With line x
 * Default / Primary / Success / Warning / Destructive). A white card (radius md, drop lg) that sits in
 * the page; an optional close button. Figma binds its colours to older palette names; each one is
 * mapped to the DS token with the same colour so it also works in dark mode.
 *
 * `variant="banner"` is the lasting, tinted strip at the top of a window or section (what `Banner`
 * drew): an icon disc, the title and its description on one line, an action and a close button.
 */

/** @deprecated The old colour names; use `tone` (default -> neutral, primary -> accent, error -> danger). */
export type AlertColor = 'default' | 'primary' | 'success' | 'warning' | 'error';
export type AlertVariant = 'icon' | 'line' | 'banner';

const TONE: Record<Tone, { box: string; glyph: string; line: string; title: string }> = {
  neutral: {
    box: 'bg-[var(--ds-bg-surface-gray-fill-quaternary)]',
    glyph: 'text-[var(--ds-text-default-secondary)]',
    line: 'bg-[var(--ds-stroke-default-solid-primary)]',
    title: 'text-[var(--ds-text-default-primary)]',
  },
  accent: {
    box: 'bg-[var(--ds-bg-surface-indigo-fill-quaternary)]',
    glyph: 'text-[var(--ds-text-indigo-tertiary)]',
    line: 'bg-[var(--ds-bg-surface-indigo-solid-tertiary)]',
    title: 'text-[var(--ds-text-indigo-secondary)]',
  },
  info: {
    box: 'bg-[var(--ds-bg-surface-blue-fill-quaternary)]',
    glyph: 'text-[var(--ds-text-blue-tertiary)]',
    line: 'bg-[var(--ds-bg-surface-blue-solid-tertiary)]',
    title: 'text-[var(--ds-text-blue-secondary)]',
  },
  success: {
    box: 'bg-[var(--ds-bg-surface-success-fill-quaternary)]',
    glyph: 'text-[var(--ds-text-success-tertiary)]',
    line: 'bg-[var(--ds-bg-surface-success-solid-tertiary)]',
    title: 'text-[var(--ds-text-success-secondary)]',
  },
  warning: {
    box: 'bg-[var(--ds-bg-surface-warning-fill-quaternary)]',
    glyph: 'text-[var(--ds-text-warning-tertiary)]',
    line: 'bg-[var(--ds-bg-surface-warning-solid-tertiary)]',
    title: 'text-[var(--ds-text-warning-secondary)]',
  },
  danger: {
    box: 'bg-[var(--ds-bg-surface-error-fill-quaternary)]',
    glyph: 'text-[var(--ds-text-error-tertiary)]',
    line: 'bg-[var(--ds-bg-surface-error-solid-tertiary)]',
    title: 'text-[var(--ds-text-error-secondary)]',
  },
};

/** The banner's tint and ink per tone (accent..danger are Banner's info..danger exactly). */
const BANNER: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: 'bg-[var(--ds-bg-states-gray-accent-default)]', fg: 'text-[var(--ds-text-default-secondary)]' },
  accent: { bg: 'bg-[var(--sys-accent-soft)]', fg: 'text-[var(--sys-accent-text)]' },
  info: { bg: 'bg-[var(--ds-bg-states-blue-accent-default)]', fg: 'text-[var(--ds-text-blue-secondary)]' },
  success: { bg: 'bg-[var(--ds-bg-states-success-accent-default)]', fg: 'text-[var(--ds-text-success-secondary)]' },
  warning: { bg: 'bg-[var(--ds-bg-states-warning-accent-default)]', fg: 'text-[var(--ds-text-warning-secondary)]' },
  danger: { bg: 'bg-[var(--ds-bg-states-error-accent-default)]', fg: 'text-[var(--ds-text-error-secondary)]' },
};

export interface AlertProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'color'> {
  /** What the message means. Default `neutral`. */
  tone?: Tone;
  /** @deprecated Use `tone`. */
  color?: AlertColor;
  /** `icon` shows the icon in a tinted box; `line` shows a coloured bar instead; `banner` is the tinted strip. */
  variant?: AlertVariant;
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** The next step, before the close button (a Button). */
  actions?: ReactNode;
  /** Shows the close button. */
  onClose?: () => void;
  closeLabel?: string;
  ref?: Ref<HTMLDivElement>;
}

const CLOSE_GLYPH = (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3.5">
    <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export function Alert({ tone: ownTone, color, variant = 'icon', icon, title, description, actions, onClose, closeLabel = 'Dismiss', className, ref, ...rest }: AlertProps) {
  if (color !== undefined) deprecated('Alert', 'color', 'tone');
  const tone: Tone = ownTone ?? toTone(color === 'default' ? 'neutral' : color);

  if (variant === 'banner') {
    const b = BANNER[tone];
    return (
      <div
        ref={ref}
        role={tone === 'danger' ? 'alert' : 'status'}
        data-ds-component="Alert"
        data-variant="banner"
        className={cn('flex w-full items-center gap-3 rounded-[var(--ds-radius-5xl)] px-3 py-2.5', b.bg, className)}
        {...rest}
      >
        {icon && <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--sys-surface)] [&_svg]:size-4', b.fg)}>{icon}</span>}
        <div className="ds-text-p-sm min-w-0 flex-1 text-[var(--sys-ink-muted)]">
          <span className={cn('font-semibold', b.fg)}>{title}</span>
          {description && <span> {description}</span>}
        </div>
        {actions}
        {onClose && <Button intent="ghostGray" size="sm" shape="pill" aria-label={closeLabel} ai={{ label: closeLabel, effect: 'view' }} onClick={onClose} icon={CLOSE_GLYPH} iconSize={14} />}
      </div>
    );
  }

  const t = TONE[tone];
  return (
    <div
      ref={ref}
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      data-ds-component="Alert"
      className={cn(
        'flex w-full items-start gap-2 rounded-[var(--ds-radius-md)] border border-[color:var(--ds-stroke-default-accent-tertiary)] bg-[var(--ds-bg-surface-default-1)] p-2 [box-shadow:var(--ds-shadow-drop-lg)]',
        className
      )}
      {...rest}
    >
      <div className="flex min-w-0 flex-1 items-stretch gap-3">
        {variant === 'icon' ? (
          icon && <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-[var(--ds-radius-md)] [&_svg]:size-5', t.box, t.glyph)}>{icon}</span>
        ) : (
          <span aria-hidden className={cn('w-1 shrink-0 rounded-full', t.line)} />
        )}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-0.5">
          <div className={cn('ds-text-p-sm font-medium', t.title)}>{title}</div>
          {description && <div className="ds-text-p-sm text-[var(--ds-text-default-secondary)]">{description}</div>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5 self-center">{actions}</div>}
      {onClose && <Button intent="ghostGray" size="sm" aria-label={closeLabel} ai={{ label: closeLabel, effect: 'view' }} onClick={onClose} icon={CLOSE_GLYPH} iconSize={14} />}
    </div>
  );
}
