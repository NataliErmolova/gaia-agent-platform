'use client';

import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { DURATION, SIDE_NAV, SPRING } from '../motion';
import { Tooltip } from '../Menu/Menu';
import type { AiHint } from '@/lib/ai';

/*
  SideNav (added for the Control Tower demo, 2026-12-05): an app's screens as a column on the left, in
  its own framed panel. It folds to an icon rail (`collapsed`) and back: the panel's width animates as
  one piece (the panel owns its border and fill), labels fade, icons stay where they are. In the rail
  every item names itself in a tooltip. `head` sits on top (the app's name card), `foot` at the bottom
  (status, theme, the fold button). On phones use a bottom bar instead (the host decides).
*/

export interface SideNavItem {
  value: string;
  label: string;
  icon: ReactNode;
  /** A small count after the label (in the rail: a dot on the icon). */
  count?: number;
}

export interface SideNavProps {
  items: SideNavItem[];
  value: string;
  onValueChange: (value: string) => void;
  collapsed?: boolean;
  /** The app's name and icon, above the items (in the rail: just the icon). */
  title?: string;
  icon?: ReactNode;
  foot?: ReactNode;
  'aria-label'?: string;
  ai?: AiHint;
}

export function SideNav({ items, value, onValueChange, collapsed = false, title, icon, foot, 'aria-label': label = 'Screens' }: SideNavProps) {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.nav
      data-ds-component="SideNav"
      aria-label={label}
      initial={false}
      animate={{ width: collapsed ? SIDE_NAV.rail : SIDE_NAV.expanded }}
      transition={reduced ? { duration: 0 } : SPRING.settle}
      className="ds-ring relative flex h-full shrink-0 flex-col gap-4 overflow-hidden rounded-[var(--app-body-radius,32px)] bg-[var(--sys-shell-tint)] p-3 text-text-primary [box-shadow:var(--sys-shadow-raised)]"
    >
      {title && (
        <div className="flex h-12 min-w-0 shrink-0 items-center gap-3 pr-3">
          <span className="flex size-12 shrink-0 items-center justify-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-[var(--brand-app-mark,var(--ds-bg-states-indigo-solid-default))] text-[var(--ds-text-oncolor-primary)] [&_svg]:size-4">{icon}</span>
          </span>
          <motion.span initial={false} animate={{ opacity: collapsed ? 0 : 1 }} transition={{ duration: collapsed ? DURATION.out : DURATION.in }}
            className="ds-text-p-md min-w-0 flex-1 truncate font-semibold">
            {title}
          </motion.span>
        </div>
      )}
      <ul className="flex min-w-0 flex-1 flex-col gap-1">
        {items.map(item => {
          const on = item.value === value;
          const button = (
            <button
              type="button"
              aria-current={on ? 'page' : undefined}
              aria-label={collapsed ? item.label : undefined}
              onClick={() => onValueChange(item.value)}
              className={cn(
                'group flex h-12 w-full min-w-0 items-center gap-3 rounded-full pr-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]',
                on
                  ? 'bg-[var(--ds-bg-states-indigo-accent-default)] text-[var(--ds-text-indigo-tertiary)]'
                  : 'text-[var(--ds-text-default-secondary)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--ds-bg-states-gray-accent-default)]'
              )}
            >
              <span className="relative flex size-12 shrink-0 items-center justify-center [&_svg]:size-4">
                {item.icon}
                {collapsed && !!item.count && (
                  <span aria-hidden className="absolute right-3 top-3 size-2 rounded-full bg-[var(--ds-bg-states-error-solid-default)]" />
                )}
              </span>
              <motion.span
                initial={false}
                animate={{ opacity: collapsed ? 0 : 1 }}
                transition={{ duration: collapsed ? DURATION.out : DURATION.in }}
                className="ds-text-p-sm min-w-0 flex-1 truncate font-semibold"
              >
                {item.label}
              </motion.span>
              {!!item.count && (
                <motion.span
                  initial={false}
                  animate={{ opacity: collapsed ? 0 : 1 }}
                  transition={{ duration: collapsed ? DURATION.out : DURATION.in }}
                  className="ds-text-p-xs flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--ds-bg-states-error-solid-default)] px-1.5 font-semibold tabular-nums text-[var(--ds-text-oncolor-primary)]"
                >
                  {item.count}
                </motion.span>
              )}
            </button>
          );
          return (
            <li key={item.value} className="min-w-0">
              {collapsed ? <Tooltip content={item.label} side="right">{button}</Tooltip> : button}
            </li>
          );
        })}
      </ul>
      {foot && <div className="flex min-w-0 shrink-0 flex-col gap-2">{foot}</div>}
    </motion.nav>
  );
}

/** One row of the side navigation's foot (status, theme, fold): an icon button that shows its label when open. */
export function SideNavAction({ icon, label, onClick, collapsed, trailing }: { icon: ReactNode; label: string; onClick?: () => void; collapsed?: boolean; trailing?: ReactNode }) {
  const button = (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-12 w-full min-w-0 items-center gap-3 rounded-full pr-3 text-left text-[var(--ds-text-default-secondary)] transition-colors duration-150 focus-visible:outline-none focus-visible:[box-shadow:var(--ds-shadow-focus-primary)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--ds-bg-states-gray-accent-default)]"
    >
      <span className="flex size-12 shrink-0 items-center justify-center [&_svg]:size-4">{icon}</span>
      <motion.span initial={false} animate={{ opacity: collapsed ? 0 : 1 }} transition={{ duration: collapsed ? DURATION.out : DURATION.in }}
        className="ds-text-p-sm min-w-0 flex-1 truncate">
        {label}
      </motion.span>
      {trailing && (
        <motion.span initial={false} animate={{ opacity: collapsed ? 0 : 1 }} transition={{ duration: collapsed ? DURATION.out : DURATION.in }} className="shrink-0">
          {trailing}
        </motion.span>
      )}
    </button>
  );
  return collapsed ? <Tooltip content={label} side="right">{button}</Tooltip> : button;
}
