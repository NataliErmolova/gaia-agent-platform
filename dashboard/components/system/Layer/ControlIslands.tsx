'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUpRightFromSquare } from '@/components/system/icons';
import type { ReactNode } from 'react';
import type { AiHint } from '@/lib/ai';
import { Button, type ButtonIconSize } from '../Button/Button';
import { CloseGlyph } from '../Overlay/Overlay';
import { Tabs, type TabsProps } from '../Tabs/Tabs';
import { Island } from './Layer';
import { Tooltip } from '../Menu/Menu';
import { deprecated } from '../vocabulary';

export type ViewIslandProps = Pick<TabsProps, 'items' | 'value' | 'onValueChange' | 'ai' | 'aria-label' | 'minimize'> & { className?: string };

/** Switches presentation of the same results. Use icon labels for icon-only views. */
export function ViewIsland({ className, 'aria-label': label = 'View', minimize = 'phone', ...tabs }: ViewIslandProps) {
  if (tabs.items.length < 2) return null;
  return (
    <Island data-ds-component="ViewIsland" size="auto" pad="xs" className={className}>
      {/* xs: a 32px track, the height of every control in an app header. */}
      <Tabs {...tabs} size="xs" shape="pill" aria-label={label} minimize={minimize} />
    </Island>
  );
}

export interface NavigationIslandProps {
  /** Leaves the page the member is in, back to the one it was opened from (one level up). */
  onBack: () => void;
  disabled?: boolean;
  className?: string;
  ai?: AiHint;
}

const Chevron = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden className="size-3.5">
    <path d="M12 5l-5 5 5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Back, and only Back: apps never show Forward. It shows only once the member has gone into a page
 * (the AppToolbar decides that from its depth), and it takes them out of that page.
 */
export function NavigationIsland({ onBack, disabled, className, ai }: NavigationIslandProps) {
  return (
    <Island data-ds-component="NavigationIsland" role="group" aria-label="Navigation" size="auto" pad="xs" className={className}>
      <Button intent="surface" shape="pill" size="sm" icon={<Chevron />} iconSize={14} aria-label="Back" title="Back" data-key="back" ai={ai ?? { label: 'Back', effect: 'view' }} disabled={disabled} onClick={onBack} />
    </Island>
  );
}

const MinusGlyph = (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3.5">
    <path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export interface WindowOptionsIslandProps {
  /** @deprecated Settings are not a window control: put an app's settings in its own trailing island. Ignored. */
  onOpenSettings?: () => void;
  /** Opens the app full screen in its own tab (its standalone route, drawn with AppFullscreen). The app passes it; the island never guesses a URL. */
  onOpenInNewTab?: () => void;
  /** Folds the app into the dock and keeps its state (open page, sections, scroll). The window host supplies it where a dock exists. */
  onMinimize?: () => void;
  /** Closes the app; its state is not kept (it still shows in the dock as recently opened). */
  onClose?: () => void;
  closeDisabled?: boolean;
  closeAi?: AiHint;
  className?: string;
  ai?: false;
}

/** Why a window control is unavailable, shown in its tooltip. */
const UNAVAILABLE: Record<'new-tab' | 'minimize' | 'close', string> = {
  'new-tab': 'This app can’t open in its own tab yet',
  minimize: 'Minimize keeps the app in the dock, which isn’t here',
  close: 'Can’t close right now',
};

/**
 * The window controls of every app, always the same three in the same order: open in a new tab,
 * minimize (keeps the app's state), close (doesn't). One the host can't do is disabled with the reason.
 */
export function WindowOptionsIsland({ onOpenSettings, onOpenInNewTab, onMinimize, onClose, closeDisabled, closeAi, className, ai }: WindowOptionsIslandProps) {
  if (onOpenSettings !== undefined) deprecated('WindowOptionsIsland', 'onOpenSettings', 'a trailing island in the app');
  const actions: { key: 'new-tab' | 'minimize' | 'close'; label: string; icon: ReactNode; iconSize?: ButtonIconSize; run?: () => void; blocked?: boolean }[] = [
    { key: 'new-tab', label: 'Open in new tab', icon: <FontAwesomeIcon icon={faArrowUpRightFromSquare} aria-hidden />, iconSize: 14, run: onOpenInNewTab },
    { key: 'minimize', label: 'Minimize', icon: MinusGlyph, iconSize: 14, run: onMinimize },
    { key: 'close', label: 'Close', icon: CloseGlyph, iconSize: 14, run: onClose, blocked: closeDisabled },
  ];
  return (
    <Island data-ds-component="WindowOptionsIsland" role="group" aria-label="Window options" size="auto" pad="xs" gap="md" className={className}>
      {actions.map(({ key, label, icon, iconSize, run, blocked }) => {
        const off = !run || !!blocked;
        const button = (
          <Button key={key} intent="white" shape="pill" size="sm" icon={icon} iconSize={iconSize} aria-label={label} title={off ? undefined : label} data-key={key}
            disabled={off} ai={(key === 'close' ? closeAi : undefined) ?? ai ?? { label, effect: 'view' }} onClick={run} />
        );
        // A disabled button gets no pointer events, so its reason hangs on a wrapper.
        return off && !blocked ? (
          <Tooltip key={key} content={UNAVAILABLE[key]} side="bottom"><span className="inline-flex">{button}</span></Tooltip>
        ) : button;
      })}
    </Island>
  );
}
