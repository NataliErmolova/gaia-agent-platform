'use client';
import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { Button, type ButtonProps, type ButtonTone } from '../Button/Button';
import { deprecated } from '../vocabulary';
import { HeaderGroup } from '../Header/Header';
import { Island, TitleIsland } from '../Layer/Layer';
import type { TitleCrumb } from '../Layer/Layer';
import { Presence, useDirection } from '../motion';
import { NavigationIsland, WindowOptionsIsland, type WindowOptionsIslandProps } from '../Layer/ControlIslands';
import { AppLayoutContext, useScreenLayout } from '../responsive';
import { placeIslands, type AppLayout, type PlacedIsland } from './placement';
import { AppWindowBody } from '../AppWindow/AppWindowBody';
export type AppToolbarSpacing = 'md' | 'sm';
export interface AppToolbarProps extends Pick<WindowOptionsIslandProps, 'onMinimize' | 'onClose' | 'onOpenSettings' | 'onOpenInNewTab' | 'closeDisabled' | 'closeAi'> {
    title: ReactNode;
    path?: TitleCrumb[];
    subtitle?: string;
    icon?: ReactNode;
    iconBg?: string;
    iconFg?: string;
    iconColor?: string;
    onBack?: () => void;
    backDisabled?: boolean;
    backAi?: AiHint;
    depth?: number;
    islands?: readonly PlacedIsland[];
    team?: never;
    teamContainer?: HTMLElement | null;
    layout?: 'auto' | AppLayout;
    leading?: ReactNode;
    trailing?: ReactNode;
    wrapTrailing?: (group: ReactNode) => ReactNode;
    actions?: ReactNode;
    windowControls?: boolean;
    spacing?: AppToolbarSpacing;
    titleClassName?: string;
    className?: string;
}
export function AppToolbar({ title, path, subtitle, icon, iconBg = 'bg-primary-shades-base', iconFg, iconColor, onBack, backDisabled, backAi, closeAi, closeDisabled, depth, islands, team, teamContainer, layout: layoutProp = 'auto', leading, trailing, wrapTrailing, actions, windowControls = true, onMinimize, onClose, onOpenSettings, onOpenInNewTab, spacing = 'md', titleClassName, className, }: AppToolbarProps) {
    if (iconColor !== undefined)
        deprecated('AppToolbar', 'iconColor', 'iconFg');
    const glyphColor = iconFg ?? iconColor ?? 'text-generic-white';
    const level = depth ?? (path ? Math.max(0, path.length - 1) : onBack ? 1 : 0);
    const steps = path && pressableSteps(path, onBack, backDisabled);
    const direction = useDirection(level);
    const screen = useScreenLayout();
    const layout: AppLayout = layoutProp === 'auto' ? screen : layoutProp;
    const phone = layout === 'phone';
    const withBottomBar = layout !== 'desktop';
    const spots = placeIslands(islands, layout);
    const gap = phone || spacing === 'sm' ? 8 : 16;
    const showBack = !!onBack && level > 0;
    return (<AppLayoutContext.Provider value={layout}>
    <div data-ds-component="AppToolbar" data-layout={layout} className={cn('flex w-full min-w-0 items-center', gap === 8 ? 'gap-2' : 'gap-4', className)}>
      <ToolbarIsland className="min-w-0 shrink">
        <TitleIsland variant="card" icon={icon ? <span className={glyphColor}>{icon}</span> : undefined} iconBg={iconBg} title={title} path={withBottomBar ? undefined : steps} fluid={withBottomBar} subtitle={subtitle} direction={direction} markAppName={withBottomBar || level === 0} iconOnly={phone} className={cn('min-w-0 shrink', titleClassName)}/>
      </ToolbarIsland>
      
      <Presence show={showBack} preset="grow" className="flex shrink-0">
        <NavigationIsland onBack={onBack!} disabled={backDisabled} ai={backAi}/>
      </Presence>
      <HeaderGroup depth={level} gap={gap} className="min-w-0 flex-1">
        {withBottomBar ? null : spots.start}
        {leading}
      </HeaderGroup>
      {(trailing !== undefined || spots.end.length > 0 || spots.header.length > 0) &&
            (wrapTrailing ?? (g => g))(<HeaderGroup depth={level} gap={gap} align="end" className="shrink-0">
            {withBottomBar ? spots.header : spots.end}
            {trailing}
          </HeaderGroup>)}
      {actions ?? (windowControls && <WindowOptionsIsland onOpenSettings={onOpenSettings} onOpenInNewTab={onOpenInNewTab} onMinimize={onMinimize} onClose={onClose} closeDisabled={closeDisabled} closeAi={closeAi}/>)}
    </div>
    </AppLayoutContext.Provider>);
}
const warnedSteps = new Set<string>();
function pressableSteps(path: TitleCrumb[], onBack: (() => void) | undefined, backDisabled: boolean | undefined): TitleCrumb[] {
    return path.map((step, i) => {
        if (i === path.length - 1 || step.onClick || step.render)
            return step;
        if (i === path.length - 2 && onBack)
            return { ...step, onClick: onBack, disabled: step.disabled ?? backDisabled };
        if (process.env.NODE_ENV !== 'production' && !warnedSteps.has(step.id)) {
            warnedSteps.add(step.id);
            console.warn(`[AppToolbar] path step "${step.id}" has no onClick: every step before the last should go back to it.`);
        }
        return step;
    });
}
export function ToolbarIsland({ className, children, ...rest }: {
    className?: string;
    children: ReactNode;
    'aria-label'?: string;
    role?: string;
}) {
    return (<Island data-ds-component="ToolbarIsland" role={rest.role ?? (rest['aria-label'] ? 'group' : undefined)} aria-label={rest['aria-label']} gap="md" size="auto" pad="xs" className={className}>
      {children}
    </Island>);
}
export interface ToolbarIconButtonProps {
    icon: ReactNode;
    label: string;
    onClick?: () => void;
    disabled?: boolean;
    tone?: ButtonTone;
    danger?: boolean;
    pressed?: boolean;
    ai?: AiHint | false;
    ref?: Ref<HTMLButtonElement>;
}
export function ToolbarIconButton({ icon, label, onClick, disabled, tone, danger, pressed, ai, ref }: ToolbarIconButtonProps) {
    if (danger !== undefined)
        deprecated('ToolbarIconButton', 'danger', 'tone="danger"');
    const red = (tone ?? (danger ? 'danger' : 'neutral')) === 'danger' && !pressed;
    return (<Button ref={ref} intent={pressed ? 'filledPrimary' : 'white'} tone={red ? 'danger' : 'neutral'} shape="pill" size="sm" icon={icon} aria-label={label} aria-pressed={pressed} title={label} disabled={disabled} onClick={onClick} ai={ai === undefined ? { label, effect: 'view' } : ai}/>);
}
export interface ToolbarButtonProps {
    icon?: ReactNode;
    children: ReactNode;
    variant?: 'primary' | 'quiet';
    tone?: 'primary' | 'quiet';
    onClick?: () => void;
    disabled?: boolean;
    disabledReason?: string;
    loading?: ButtonProps['loading'];
    ai?: AiHint | false;
    ref?: Ref<HTMLButtonElement>;
}
export function ToolbarButton({ icon, children, variant, tone, onClick, disabled, disabledReason, loading, ai, ref }: ToolbarButtonProps) {
    if (tone !== undefined)
        deprecated('ToolbarButton', 'tone', 'variant');
    const look = variant ?? tone ?? 'primary';
    return (<Button ref={ref} minimize="phone" intent={look === 'primary' ? 'filledPrimary' : 'white'} shape="pill" size="sm" iconLeft={icon} disabled={disabled} title={disabled ? disabledReason : undefined} loading={loading} onClick={onClick} ai={ai === undefined ? { effect: 'view' } : ai}>
      {children}
    </Button>);
}
export const WINDOW_TITLE_TINT = 'bg-bg-solid-primary';
export const WINDOW_FRAME_WIDTH = 1408;
export function AppToolbarFrame({ children, framedBody = true, width = WINDOW_FRAME_WIDTH }: {
    children: ReactNode;
    framedBody?: boolean;
    width?: number;
}) {
    return (<div className="w-max max-w-none rounded-[36px] bg-black/25 p-2">
      <div className="ds-ring relative overflow-hidden rounded-[var(--ds-radius-max)] bg-[var(--sys-shell-tint)]" style={{ width }}>
        <div className="flex h-20 items-center p-4">{children}</div>
        <div className="mx-2 h-8"><AppWindowBody framed={framedBody}/></div>
      </div>
    </div>);
}
