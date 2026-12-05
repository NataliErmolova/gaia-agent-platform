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
export type StateKind = 'empty' | 'no-results' | 'error' | 'offline' | 'loading';
export type StateSize = 'line' | 'card' | 'section' | 'page';
export type StateVariant = 'centered' | 'message';
export type StateFrame = 'dashed' | 'plain' | 'surface' | 'panel';
const DEFAULTS: Record<Exclude<StateKind, 'loading'>, {
    icon: ReactNode;
    title: string;
    description?: string;
}> = {
    empty: { icon: <FontAwesomeIcon icon={faInbox}/>, title: 'Nothing here yet' },
    'no-results': { icon: <FontAwesomeIcon icon={faMagnifyingGlass}/>, title: 'No matches', description: 'Try other words or clear the filters.' },
    error: { icon: <FontAwesomeIcon icon={faCircleExclamation}/>, title: 'This didn’t load', description: 'Something went wrong on our side. Try again.' },
    offline: { icon: <FontAwesomeIcon icon={faWifiSlash}/>, title: 'You’re offline', description: 'It loads again when you’re back online.' },
};
export interface StateBlockProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
    kind: StateKind;
    size?: StateSize;
    variant?: StateVariant;
    frame?: StateFrame;
    align?: 'start' | 'stretch';
    icon?: ReactNode;
    title?: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    onRetry?: () => void;
    retryLabel?: string;
    skeleton?: ReactNode;
    className?: string;
}
export function StateBlock({ kind, size = 'card', variant = 'centered', frame, align = 'start', icon, title, description, action, onRetry, retryLabel = 'Try again', skeleton, className, ...rest }: StateBlockProps) {
    if (kind === 'loading') {
        if (size === 'line')
            return (<div role="status" data-ds-component="StateBlock" className={cn('ds-text-p-sm flex items-center gap-2 px-3 py-2 text-text-tertiary', className)} {...rest}>
          <Spinner size="sm"/> {title ?? 'Loading…'}
        </div>);
        return (<div role="status" aria-label="Loading" data-ds-component="StateBlock" className={cn('flex w-full flex-col gap-2', size === 'page' && 'p-4', className)} {...rest}>
        {skeleton ?? Array.from({ length: size === 'page' ? 6 : 3 }, (_, i) => <SkeletonRow key={i} variant="tile"/>)}
      </div>);
    }
    const d = DEFAULTS[kind];
    const glyph = icon === undefined ? d.icon : icon;
    const words = description === undefined ? d.description : description;
    const role = kind === 'error' ? 'alert' : undefined;
    const retryButton = (kind === 'error' || kind === 'offline') && onRetry ? (<Button intent="white" shape="pill" size="sm" ai={{ label: retryLabel, effect: 'view' }} onClick={onRetry}>
      {retryLabel}
    </Button>) : null;
    if (size === 'line')
        return (<div role={kind === 'error' ? 'alert' : 'status'} data-ds-component="StateBlock" className={cn('ds-text-p-sm flex min-w-0 flex-wrap items-center gap-2 px-3 py-2', kind === 'error' ? 'text-[var(--ds-text-error-tertiary)]' : 'text-text-tertiary', className)} {...rest}>
        {glyph && <span className="flex shrink-0 [&_svg]:size-3.5">{glyph}</span>}
        <span className="min-w-0 flex-1">{title ?? d.title}</span>
        {retryButton && (<Button intent="link" size="sm" ai={{ label: retryLabel, effect: 'view' }} onClick={onRetry}>
            {retryLabel}
          </Button>)}
        {action}
      </div>);
    if (variant === 'message') {
        const body = (<>
        <p className="ds-text-p-sm text-[var(--ds-text-default-secondary)]">{title ?? d.title}</p>
        {retryButton}
        {action}
      </>);
        if (frame === 'panel')
            return (<PanelCard role={role} data-ds-component="StateBlock" className={className} {...rest}>
          {body}
        </PanelCard>);
        return (<Surface level="card" role={role} data-ds-component="StateBlock" className={cn('flex w-full min-w-0 flex-col gap-2 p-4', align === 'start' && 'items-start gap-3', className)} {...rest}>
        {body}
      </Surface>);
    }
    const large = size !== 'card';
    const dashed = (frame ?? (size === 'page' ? 'plain' : 'dashed')) === 'dashed';
    const actions = retryButton || action ? <>{retryButton}{action}</> : null;
    const centered = (<div role={role} data-ds-component="StateBlock" className={cn('flex w-full flex-col items-center justify-center text-center', large ? 'gap-3 px-6 py-10' : 'gap-2 px-4 py-6', dashed && 'rounded-[var(--ds-radius-6xl)] border border-dashed border-[color:var(--sys-border-strong)]', size !== 'page' && className)} {...(size === 'page' ? {} : rest)}>
      {glyph && (<span className={cn('flex items-center justify-center rounded-full bg-[var(--sys-accent-soft)] text-[var(--sys-accent-text)]', large ? 'size-12 [&_svg]:size-5' : 'size-10 [&_svg]:size-4')}>
          {glyph}
        </span>)}
      <div className="flex max-w-[360px] flex-col gap-1">
        <div className={cn('font-semibold text-[var(--sys-ink)]', large ? 'ds-text-p-lg' : 'ds-text-p-md')}>{title ?? d.title}</div>
        {words && <div className="ds-text-p-sm text-[var(--sys-ink-muted)]">{words}</div>}
      </div>
      {actions && <div className="mt-1 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>);
    if (size !== 'page')
        return centered;
    return (<div className={cn('flex min-h-[320px] flex-1 items-center justify-center p-6', className)} {...rest}>
      {centered}
    </div>);
}
export interface SaveBarProps {
    changes: number;
    onSave: () => void;
    onDiscard: () => void;
    saving?: boolean;
    error?: ReactNode;
    restored?: boolean;
    saveLabel?: string;
    message?: ReactNode;
    position?: 'float' | 'inline';
    className?: string;
}
export function SaveBar({ changes, onSave, onDiscard, saving = false, error, restored = false, saveLabel = 'Save', message, position = 'float', className }: SaveBarProps) {
    return (<SaveDiscard variant="bar" changes={changes} onSave={onSave} onDiscard={onDiscard} saving={saving} error={error} restored={restored} saveLabel={saveLabel} message={message} position={position} className={className}/>);
}
