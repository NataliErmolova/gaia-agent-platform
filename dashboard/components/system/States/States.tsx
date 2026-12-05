'use client';

import type { HTMLAttributes, ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleExclamation, faClockRotateLeft, faInbox, faMagnifyingGlass, faWifiSlash } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Spinner } from '../Feedback/Spinner';
import { Island, Surface } from '../Layer/Layer';
import { PanelCard } from '../Layout/Layout';
import { SkeletonRow } from './Skeleton';
import { Presence } from '../motion';
import { SaveDiscard } from '../ActionIsland/ActionIsland';

/*
  States and the save bar.

  StateBlock: why there's nothing to show, one component for every app (main has 5–6 looks per
  area: layers LoadStates, products PanelBlocks, paneKit blocks, settings states, admin Empty*,
  web-builder, analytics).
      kind   empty | no-results | error | offline | loading
      size     line (inside a row or a small card) | card (a section) | section (large, in a list) | page (a whole view)
      variant  centered (icon disc, centred words) | message (one line in a card, its next step under it)
  EmptyState is StateBlock kind="empty"; the layers LoadStates and the Products state cards are
  `variant="message"`.

  SaveBar: unsaved changes, on a floating island at the foot of the area it saves (layers
  ActionIsland, paneKit SaveBar, CommitBar, the editor bars). It says how many changes, saves,
  discards, shows saving and why a save failed, and offers a restored draft. On phones and
  tablets it rises above the app's bottom bar (--app-bottom-bar).
*/

export type StateKind = 'empty' | 'no-results' | 'error' | 'offline' | 'loading';
/**
 * line: inside a row or a small card. card: a section (small type). section: a large block inside a
 * list or panel (large type, no page wrapper). page: a whole view (large type, centred in 320px+).
 */
export type StateSize = 'line' | 'card' | 'section' | 'page';
/** centered: icon disc, title and words centred (the empty state look). message: one line in a card, its next step under it. */
export type StateVariant = 'centered' | 'message';
/** centered: `dashed` edge or `plain`. message: on a `surface` card or a `panel` (PanelCard). */
export type StateFrame = 'dashed' | 'plain' | 'surface' | 'panel';

const DEFAULTS: Record<Exclude<StateKind, 'loading'>, { icon: ReactNode; title: string; description?: string }> = {
  empty: { icon: <FontAwesomeIcon icon={faInbox} />, title: 'Nothing here yet' },
  'no-results': { icon: <FontAwesomeIcon icon={faMagnifyingGlass} />, title: 'No matches', description: 'Try other words or clear the filters.' },
  error: { icon: <FontAwesomeIcon icon={faCircleExclamation} />, title: 'This didn’t load', description: 'Something went wrong on our side. Try again.' },
  offline: { icon: <FontAwesomeIcon icon={faWifiSlash} />, title: 'You’re offline', description: 'It loads again when you’re back online.' },
};

export interface StateBlockProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  kind: StateKind;
  size?: StateSize;
  /** Default `centered`. */
  variant?: StateVariant;
  /** Default: centered `dashed` (card, section) / `plain` (page); message `surface`. */
  frame?: StateFrame;
  /** message: `start` keeps the action's own width (12px gap); `stretch` lets a row action fill the card (8px gap). Default `start`. */
  align?: 'start' | 'stretch';
  /** Leave out for the kind's glyph; `null` for none. */
  icon?: ReactNode;
  title?: ReactNode;
  /** Leave out for the kind's words; `null` for none. */
  description?: ReactNode;
  /** The next step (Create…, Clear filters). Error states get Try again from `onRetry`. */
  action?: ReactNode;
  onRetry?: () => void;
  /** The retry button's words. Default "Try again". */
  retryLabel?: string;
  /** loading: what the skeleton looks like (default rows). */
  skeleton?: ReactNode;
  className?: string;
}

export function StateBlock({ kind, size = 'card', variant = 'centered', frame, align = 'start', icon, title, description, action, onRetry, retryLabel = 'Try again', skeleton, className, ...rest }: StateBlockProps) {
  if (kind === 'loading') {
    if (size === 'line')
      return (
        <div role="status" data-ds-component="StateBlock" className={cn('ds-text-p-sm flex items-center gap-2 px-3 py-2 text-text-tertiary', className)} {...rest}>
          <Spinner size="sm" /> {title ?? 'Loading…'}
        </div>
      );
    return (
      <div role="status" aria-label="Loading" data-ds-component="StateBlock" className={cn('flex w-full flex-col gap-2', size === 'page' && 'p-4', className)} {...rest}>
        {skeleton ?? Array.from({ length: size === 'page' ? 6 : 3 }, (_, i) => <SkeletonRow key={i} variant="tile" />)}
      </div>
    );
  }
  const d = DEFAULTS[kind];
  const glyph = icon === undefined ? d.icon : icon;
  const words = description === undefined ? d.description : description;
  const role = kind === 'error' ? 'alert' : undefined;
  const retryButton = (kind === 'error' || kind === 'offline') && onRetry ? (
    <Button intent="white" shape="pill" size="sm" ai={{ label: retryLabel, effect: 'view' }} onClick={onRetry}>
      {retryLabel}
    </Button>
  ) : null;

  if (size === 'line')
    return (
      <div role={kind === 'error' ? 'alert' : 'status'} data-ds-component="StateBlock" className={cn('ds-text-p-sm flex min-w-0 flex-wrap items-center gap-2 px-3 py-2', kind === 'error' ? 'text-[var(--ds-text-error-tertiary)]' : 'text-text-tertiary', className)} {...rest}>
        {glyph && <span className="flex shrink-0 [&_svg]:size-3.5">{glyph}</span>}
        <span className="min-w-0 flex-1">{title ?? d.title}</span>
        {retryButton && (
          <Button intent="link" size="sm" ai={{ label: retryLabel, effect: 'view' }} onClick={onRetry}>
            {retryLabel}
          </Button>
        )}
        {action}
      </div>
    );

  if (variant === 'message') {
    const body = (
      <>
        <p className="ds-text-p-sm text-[var(--ds-text-default-secondary)]">{title ?? d.title}</p>
        {retryButton}
        {action}
      </>
    );
    if (frame === 'panel')
      return (
        <PanelCard role={role} data-ds-component="StateBlock" className={className} {...rest}>
          {body}
        </PanelCard>
      );
    return (
      <Surface level="card" role={role} data-ds-component="StateBlock" className={cn('flex w-full min-w-0 flex-col gap-2 p-4', align === 'start' && 'items-start gap-3', className)} {...rest}>
        {body}
      </Surface>
    );
  }

  const large = size !== 'card';
  const dashed = (frame ?? (size === 'page' ? 'plain' : 'dashed')) === 'dashed';
  const actions = retryButton || action ? <>{retryButton}{action}</> : null;
  const centered = (
    <div
      role={role}
      data-ds-component="StateBlock"
      className={cn(
        'flex w-full flex-col items-center justify-center text-center',
        large ? 'gap-3 px-6 py-10' : 'gap-2 px-4 py-6',
        dashed && 'rounded-[var(--ds-radius-6xl)] border border-dashed border-[color:var(--sys-border-strong)]',
        size !== 'page' && className
      )}
      {...(size === 'page' ? {} : rest)}
    >
      {glyph && (
        <span className={cn('flex items-center justify-center rounded-full bg-[var(--sys-accent-soft)] text-[var(--sys-accent-text)]', large ? 'size-12 [&_svg]:size-5' : 'size-10 [&_svg]:size-4')}>
          {glyph}
        </span>
      )}
      <div className="flex max-w-[360px] flex-col gap-1">
        <div className={cn('font-semibold text-[var(--sys-ink)]', large ? 'ds-text-p-lg' : 'ds-text-p-md')}>{title ?? d.title}</div>
        {words && <div className="ds-text-p-sm text-[var(--sys-ink-muted)]">{words}</div>}
      </div>
      {actions && <div className="mt-1 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
  if (size !== 'page') return centered;
  return (
    <div className={cn('flex min-h-[320px] flex-1 items-center justify-center p-6', className)} {...rest}>
      {centered}
    </div>
  );
}

/* ─────────────────────────────── SaveBar ─────────────────────────────── */

export interface SaveBarProps {
  /** Unsaved changes. 0 (and not saving, no error) hides the bar. */
  changes: number;
  onSave: () => void;
  onDiscard: () => void;
  saving?: boolean;
  /** Why the last save failed. */
  error?: ReactNode;
  /** A draft from an earlier visit was put back: say so, with a way to drop it. */
  restored?: boolean;
  saveLabel?: string;
  /** Say what's unsaved in words when it's clearer than a count ("Theme changed"). */
  message?: ReactNode;
  /** `float` (default): absolute at the foot of its positioned parent. `inline`: in the flow. */
  position?: 'float' | 'inline';
  className?: string;
}

/**
 * The save bar: the ActionIsland `bar` look through its SaveDiscard preset (same look and motion).
 * @deprecated Use `<SaveDiscard variant="bar" …>` (or `ActionIsland`) from '@/components/system'.
 */
export function SaveBar({ changes, onSave, onDiscard, saving = false, error, restored = false, saveLabel = 'Save', message, position = 'float', className }: SaveBarProps) {
  return (
    <SaveDiscard
      variant="bar"
      changes={changes}
      onSave={onSave}
      onDiscard={onDiscard}
      saving={saving}
      error={error}
      restored={restored}
      saveLabel={saveLabel}
      message={message}
      position={position}
      className={className}
    />
  );
}
