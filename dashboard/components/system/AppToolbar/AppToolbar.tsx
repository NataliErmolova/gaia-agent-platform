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

/*
  AppToolbar: the header row of every app window (AppWindowModal draws it in its title bar; it also
  stands on its own, so it can be worked on and shown in every app's combination).

    [app name / path] [Back] [leading islands …]          [trailing islands …] [Team] [window]

  Islands are keyed by what they are, so when the open panel changes them they arrive, leave and
  slide with the direction of the change, and an island both panels have only moves.

  The parts the apps fill it with: ToolbarIsland (one island of buttons), ToolbarIconButton (a
  round white button), ToolbarButton (a labelled pill: primary, or quiet). Islands named for their
  job (ViewIsland, FilterIsland, TeamIsland, NavigationIsland, WindowOptionsIsland, ActionIsland)
  render nothing when they have nothing to hold; `islands` + placeIslands put them in their spot.

  Vocabulary: `variant` is the look (ToolbarButton primary | quiet), `tone="danger"` the meaning
  (a red glyph on a delete), `pressed` the on state of a toggle.
*/

export type AppToolbarSpacing = 'md' | 'sm';

export interface AppToolbarProps extends Pick<WindowOptionsIslandProps, 'onMinimize' | 'onClose' | 'onOpenSettings' | 'onOpenInNewTab' | 'closeDisabled' | 'closeAi'> {
  /** The app's name, including on phones when a nested page is open. */
  title: ReactNode;
  /**
   * A path in the title island instead of a single title (App › Section › Record). Every step before
   * the last is pressable and goes back up to it: the parent step falls back to `onBack` when it has
   * no `onClick`; deeper steps need their own (a dev warning names a missing one).
   */
  path?: TitleCrumb[];
  subtitle?: string;
  /** The glyph (or picture) in the title disc. */
  icon?: ReactNode;
  /** The disc's fill, a Tailwind bg class: the app's identity colour (default the primary indigo). */
  iconBg?: string;
  /** The glyph's colour, a Tailwind text class (default white). */
  iconFg?: string;
  /** @deprecated Use `iconFg` (the glyph's colour; `iconBg` is the disc's). */
  iconColor?: string;
  /**
   * Back: takes the member out of the page they went into (one level up). It shows only while they
   * are in a page (depth above 0); apps never get a Forward button.
   */
  onBack?: () => void;
  /** Keeps Back visible but disabled during a save or another temporary block. */
  backDisabled?: boolean;
  backAi?: AiHint;
  /** How deep the open panel is (0 the app's home). Left out: the path's length, else 1 with Back. */
  depth?: number;
  /**
   * The app's islands, each tagged with what it is (view, filter, team, actions, custom). The
   * toolbar puts them in their default spots for desktop and phone (see placement.tsx); an island can
   * override its spot. On a phone, view, filter and actions islands go to the bottom bar, which
   * AppWindowModal draws (AppBottomBar).
   */
  islands?: readonly PlacedIsland[];
  /** Space apps supply their permission key and project ID; examples may supply a sample roster. */
  /** The website's team island; not part of this copy. */
  team?: never;
  /** The app host's body element; omit to anchor the Team panel to the viewport. */
  teamContainer?: HTMLElement | null;
  /** `auto` (default): phone below 768px, tablet below 1152px or on a touch screen up to 1400px. Force one for previews. */
  layout?: 'auto' | AppLayout;
  /** Islands after the title on the left (a search, filters, a view switch). Each with a stable `key`. */
  leading?: ReactNode;
  /** Islands on the right, before the window controls. Each with a stable `key`. */
  trailing?: ReactNode;
  /** Wraps the trailing group (an app that registers its toolbar as one Assistant container). */
  wrapTrailing?: (group: ReactNode) => ReactNode;
  /** Replaces the window island (open in new tab, minimise, close) with the app's own buttons. */
  actions?: ReactNode;
  /**
   * The window controls island (open in new tab, minimise, close), always all three. `false` only
   * where the app is not a window: its full-screen tab (AppFullscreen).
   */
  windowControls?: boolean;
  /** Space between the islands: `md` 16px (default) or `sm` 8px (a tighter bar). */
  spacing?: AppToolbarSpacing;
  /** Classes for the title island (the window gives it its own tint). */
  titleClassName?: string;
  className?: string;
}

export function AppToolbar({
  title,
  path,
  subtitle,
  icon,
  iconBg = 'bg-primary-shades-base',
  iconFg,
  iconColor,
  onBack,
  backDisabled,
  backAi,
  closeAi,
  closeDisabled,
  depth,
  islands,
  team,
  teamContainer,
  layout: layoutProp = 'auto',
  leading,
  trailing,
  wrapTrailing,
  actions,
  windowControls = true,
  onMinimize,
  onClose,
  onOpenSettings,
  onOpenInNewTab,
  spacing = 'md',
  titleClassName,
  className,
}: AppToolbarProps) {
  if (iconColor !== undefined) deprecated('AppToolbar', 'iconColor', 'iconFg');
  const glyphColor = iconFg ?? iconColor ?? 'text-generic-white';
  const level = depth ?? (path ? Math.max(0, path.length - 1) : onBack ? 1 : 0);
  const steps = path && pressableSteps(path, onBack, backDisabled);
  const direction = useDirection(level);
  const screen = useScreenLayout();
  const layout: AppLayout = layoutProp === 'auto' ? screen : layoutProp;
  const phone = layout === 'phone';
  // Phones and tablets move views, filters and actions to the bottom bar.
  const withBottomBar = layout !== 'desktop';
  const spots = placeIslands(islands, layout);
  // In a compact header keep the app name, not the last breadcrumb, beside Back.
  const gap = phone || spacing === 'sm' ? 8 : 16;
  // Back only once the member is inside a page, never at the app's home.
  const showBack = !!onBack && level > 0;
  return (
    <AppLayoutContext.Provider value={layout}>
    <div data-ds-component="AppToolbar" data-layout={layout} className={cn('flex w-full min-w-0 items-center', gap === 8 ? 'gap-2' : 'gap-4', className)}>
      <ToolbarIsland className="min-w-0 shrink">
        <TitleIsland
          variant="card"
          icon={icon ? <span className={glyphColor}>{icon}</span> : undefined}
          iconBg={iconBg}
          title={title}
          path={withBottomBar ? undefined : steps}
          fluid={withBottomBar}
          subtitle={subtitle}
          direction={direction}
          markAppName={withBottomBar || level === 0}
          // A phone header keeps only the app's disc: the room goes to the controls (owner, 2026-12-02).
          iconOnly={phone}
          className={cn('min-w-0 shrink', titleClassName)}
        />
      </ToolbarIsland>
      {/* Keep one Back control immediately after the title on every layout. */}
      <Presence show={showBack} preset="grow" className="flex shrink-0">
        <NavigationIsland onBack={onBack!} disabled={backDisabled} ai={backAi} />
      </Presence>
      <HeaderGroup depth={level} gap={gap} className="min-w-0 flex-1">
        {withBottomBar ? null : spots.start}
        {leading}
      </HeaderGroup>
      {(trailing !== undefined || spots.end.length > 0 || spots.header.length > 0) &&
        (wrapTrailing ?? (g => g))(
          // Keeps its islands' size: in a crowded header only the title gives way.
          <HeaderGroup depth={level} gap={gap} align="end" className="shrink-0">
            {withBottomBar ? spots.header : spots.end}
            {trailing}
          </HeaderGroup>
        )}
      {actions ?? (windowControls && <WindowOptionsIsland onOpenSettings={onOpenSettings} onOpenInNewTab={onOpenInNewTab} onMinimize={onMinimize} onClose={onClose} closeDisabled={closeDisabled} closeAi={closeAi} />)}
    </div>
    </AppLayoutContext.Provider>
  );
}

/**
 * Every step before the last goes back up to it. The parent step falls back to Back (one level up);
 * a deeper step without its own handler stays plain, and development says which.
 */
const warnedSteps = new Set<string>();
function pressableSteps(path: TitleCrumb[], onBack: (() => void) | undefined, backDisabled: boolean | undefined): TitleCrumb[] {
  return path.map((step, i) => {
    if (i === path.length - 1 || step.onClick || step.render) return step;
    if (i === path.length - 2 && onBack) return { ...step, onClick: onBack, disabled: step.disabled ?? backDisabled };
    if (process.env.NODE_ENV !== 'production' && !warnedSteps.has(step.id)) {
      warnedSteps.add(step.id);
      console.warn(`[AppToolbar] path step "${step.id}" has no onClick: every step before the last should go back to it.`);
    }
    return step;
  });
}

/* ─────────────────────────── The parts apps fill it with ─────────────────────────── */

/** One island of the toolbar: a few buttons (or a search, an avatar stack) on the solid pill. */
export function ToolbarIsland({ className, children, ...rest }: { className?: string; children: ReactNode; 'aria-label'?: string; role?: string }) {
  return (
    <Island data-ds-component="ToolbarIsland" role={rest.role ?? (rest['aria-label'] ? 'group' : undefined)} aria-label={rest['aria-label']} gap="md" size="auto" pad="xs" className={className}>
      {children}
    </Island>
  );
}

export interface ToolbarIconButtonProps {
  icon: ReactNode;
  /** The button's name: its tooltip, its accessible name and Assistant's label. */
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  /** `danger`: the glyph in red (a delete). */
  tone?: ButtonTone;
  /** @deprecated Use `tone="danger"`. */
  danger?: boolean;
  /** A toggle that is on (a view switch's current view, an open filter): the primary fill. */
  pressed?: boolean;
  ai?: AiHint | false;
  ref?: Ref<HTMLButtonElement>;
}

/** A round white button in a toolbar island (32px). `tone="danger"` tints the glyph red (delete). */
export function ToolbarIconButton({ icon, label, onClick, disabled, tone, danger, pressed, ai, ref }: ToolbarIconButtonProps) {
  if (danger !== undefined) deprecated('ToolbarIconButton', 'danger', 'tone="danger"');
  const red = (tone ?? (danger ? 'danger' : 'neutral')) === 'danger' && !pressed;
  return (
    <Button
      ref={ref}
      intent={pressed ? 'filledPrimary' : 'white'}
      tone={red ? 'danger' : 'neutral'}
      shape="pill"
      size="sm"
      icon={icon}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      onClick={onClick}
      ai={ai === undefined ? { label, effect: 'view' } : ai}
    />
  );
}

export interface ToolbarButtonProps {
  icon?: ReactNode;
  children: ReactNode;
  /** `primary` (the app's one main act, default) or `quiet` (white). */
  variant?: 'primary' | 'quiet';
  /** @deprecated Use `variant` (tone is for meaning). */
  tone?: 'primary' | 'quiet';
  onClick?: () => void;
  disabled?: boolean;
  /** Why it is disabled, shown as its tooltip (added for Campaigns, 2026-12-02). */
  disabledReason?: string;
  /** Busy (see Button `loading`). */
  loading?: ButtonProps['loading'];
  ai?: AiHint | false;
  ref?: Ref<HTMLButtonElement>;
}

/** A labelled pill in a toolbar island: `primary` (the app's one main act) or `quiet` (white). On a phone it minimizes to its icon. */
export function ToolbarButton({ icon, children, variant, tone, onClick, disabled, disabledReason, loading, ai, ref }: ToolbarButtonProps) {
  if (tone !== undefined) deprecated('ToolbarButton', 'tone', 'variant');
  const look = variant ?? tone ?? 'primary';
  return (
    <Button ref={ref} minimize="phone" intent={look === 'primary' ? 'filledPrimary' : 'white'} shape="pill" size="sm" iconLeft={icon} disabled={disabled} title={disabled ? disabledReason : undefined} loading={loading} onClick={onClick} ai={ai === undefined ? { effect: 'view' } : ai}>
      {children}
    </Button>
  );
}

/** The title island's opaque surface inside an app window. */
export const WINDOW_TITLE_TINT = 'bg-bg-solid-primary';

/** The window frame's width on a 1440px screen (the body is 1392; the frame reaches 8px past it each side). */
export const WINDOW_FRAME_WIDTH = 1408;

/**
 * The top of an app window, for showing a toolbar outside one (the test page): the same unblurred tinted frame
 * (system corners and gradient ring), the same 80px title row with 16px padding,
 * and the first strip of the window's body under it, standing on the dim the window opens over.
 */
export function AppToolbarFrame({ children, framedBody = true, width = WINDOW_FRAME_WIDTH }: { children: ReactNode; framedBody?: boolean; /** The frame's width in px (a phone: 390). */ width?: number }) {
  return (
    <div className="w-max max-w-none rounded-[36px] bg-black/25 p-2">
      <div className="ds-ring relative overflow-hidden rounded-[var(--ds-radius-max)] bg-[var(--sys-shell-tint)]" style={{ width }}>
        <div className="flex h-20 items-center p-4">{children}</div>
        <div className="mx-2 h-8"><AppWindowBody framed={framedBody} /></div>
      </div>
    </div>
  );
}
