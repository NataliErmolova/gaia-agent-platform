import * as React from 'react';
import { cn } from '@/lib/cn';

type Tone = 'default' | 'warning' | 'danger';

export function Card({ className, tone = 'default', ...props }: React.HTMLAttributes<HTMLDivElement> & { tone?: Tone }) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4 text-foreground shadow-card',
        tone === 'warning' && 'border-warning/40 ring-1 ring-warning/20',
        tone === 'danger' && 'border-danger/40',
        className,
      )}
      {...props}
    />
  );
}

/** A card's title row: icon, title, optional count, and actions on the right. */
export function CardHeader({ icon, title, count, actions, className }: {
  icon?: React.ReactNode; title: React.ReactNode; count?: number; actions?: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 items-center justify-between gap-2', className)}>
      <div className="flex min-w-0 items-center gap-2">
        {icon && <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-3.5">{icon}</span>}
        <h3 className="line-clamp-2 min-w-0 text-sm font-semibold leading-snug">{title}</h3>
        {count !== undefined && <span className="rounded-full bg-muted px-2 text-xs font-medium tabular-nums text-muted-foreground">{count}</span>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
