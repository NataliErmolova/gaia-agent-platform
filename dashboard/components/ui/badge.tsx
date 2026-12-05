import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

export const badgeVariants = cva(
  'inline-flex max-w-full shrink-0 items-center gap-1 truncate rounded-full font-medium [&_svg]:size-3',
  {
    variants: {
      tone: {
        neutral: 'bg-muted text-muted-foreground',
        info: 'bg-primary-soft text-primary',
        accent: 'bg-accent-soft text-accent',
        success: 'bg-success-soft text-success',
        warning: 'bg-warning-soft text-warning',
        danger: 'bg-danger-soft text-danger',
      },
      size: { xs: 'h-5 px-2 text-[11px]', sm: 'h-6 px-2.5 text-xs' },
    },
    defaultVariants: { tone: 'neutral', size: 'sm' },
  },
);

export type Tone = NonNullable<VariantProps<typeof badgeVariants>['tone']>;

export function Badge({ className, tone, size, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone, size }), className)} {...props} />;
}

/** A status with a dot, for states that change (running, paused, bought). */
export function StatusPill({ tone = 'neutral', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  const dot = { neutral: 'bg-muted-foreground', info: 'bg-primary', accent: 'bg-accent', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger' }[tone];
  return (
    <span className={cn(badgeVariants({ tone, size: 'sm' }), className)}>
      <span className={cn('size-1.5 rounded-full', dot)} />
      {children}
    </span>
  );
}
