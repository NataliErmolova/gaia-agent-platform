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
export type ViewIslandProps = Pick<TabsProps, 'items' | 'value' | 'onValueChange' | 'ai' | 'aria-label' | 'minimize'> & {
    className?: string;
};
export function ViewIsland({ className, 'aria-label': label = 'View', minimize = 'phone', ...tabs }: ViewIslandProps) {
    if (tabs.items.length < 2)
        return null;
    return (<Island data-ds-component="ViewIsland" size="auto" pad="xs" className={className}>
      
      <Tabs {...tabs} size="xs" shape="pill" aria-label={label} minimize={minimize}/>
    </Island>);
}
export interface NavigationIslandProps {
    onBack: () => void;
    disabled?: boolean;
    className?: string;
    ai?: AiHint;
}
const Chevron = () => (<svg viewBox="0 0 20 20" fill="none" aria-hidden className="size-3.5">
    <path d="M12 5l-5 5 5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>);
export function NavigationIsland({ onBack, disabled, className, ai }: NavigationIslandProps) {
    return (<Island data-ds-component="NavigationIsland" role="group" aria-label="Navigation" size="auto" pad="xs" className={className}>
      <Button intent="surface" shape="pill" size="sm" icon={<Chevron />} iconSize={14} aria-label="Back" title="Back" data-key="back" ai={ai ?? { label: 'Back', effect: 'view' }} disabled={disabled} onClick={onBack}/>
    </Island>);
}
const MinusGlyph = (<svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3.5">
    <path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
  </svg>);
export interface WindowOptionsIslandProps {
    onOpenSettings?: () => void;
    onOpenInNewTab?: () => void;
    onMinimize?: () => void;
    onClose?: () => void;
    closeDisabled?: boolean;
    closeAi?: AiHint;
    className?: string;
    ai?: false;
}
const UNAVAILABLE: Record<'new-tab' | 'minimize' | 'close', string> = {
    'new-tab': 'This app can’t open in its own tab yet',
    minimize: 'Minimize keeps the app in the dock, which isn’t here',
    close: 'Can’t close right now',
};
export function WindowOptionsIsland({ onOpenSettings, onOpenInNewTab, onMinimize, onClose, closeDisabled, closeAi, className, ai }: WindowOptionsIslandProps) {
    if (onOpenSettings !== undefined)
        deprecated('WindowOptionsIsland', 'onOpenSettings', 'a trailing island in the app');
    const actions: {
        key: 'new-tab' | 'minimize' | 'close';
        label: string;
        icon: ReactNode;
        iconSize?: ButtonIconSize;
        run?: () => void;
        blocked?: boolean;
    }[] = [
        { key: 'new-tab', label: 'Open in new tab', icon: <FontAwesomeIcon icon={faArrowUpRightFromSquare} aria-hidden/>, iconSize: 14, run: onOpenInNewTab },
        { key: 'minimize', label: 'Minimize', icon: MinusGlyph, iconSize: 14, run: onMinimize },
        { key: 'close', label: 'Close', icon: CloseGlyph, iconSize: 14, run: onClose, blocked: closeDisabled },
    ];
    return (<Island data-ds-component="WindowOptionsIsland" role="group" aria-label="Window options" size="auto" pad="xs" gap="md" className={className}>
      {actions.map(({ key, label, icon, iconSize, run, blocked }) => {
            const off = !run || !!blocked;
            const button = (<Button key={key} intent="white" shape="pill" size="sm" icon={icon} iconSize={iconSize} aria-label={label} title={off ? undefined : label} data-key={key} disabled={off} ai={(key === 'close' ? closeAi : undefined) ?? ai ?? { label, effect: 'view' }} onClick={run}/>);
            return off && !blocked ? (<Tooltip key={key} content={UNAVAILABLE[key]} side="bottom"><span className="inline-flex">{button}</span></Tooltip>) : button;
        })}
    </Island>);
}
