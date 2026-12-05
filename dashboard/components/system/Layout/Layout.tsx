'use client';

import { Help } from '../Help/Help';
import { CardTitle, useCardHeads } from '../CardHeads/CardHeads';
import '../tokens/tokens.css';
import '../tokens/semantic.css';
import { Children, createContext, isValidElement, useContext, useEffect, useId, useState } from 'react';
import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AiBlockingLayer, type AiHint } from '@/lib/ai';
import { cn } from '@/lib/utils/tailwindMerge';
import { Collapse } from '../motion';
import { useAiButton } from '@/components/ui/aiShell';
import { Button } from '../Button/Button';
import { Breadcrumb } from '../Navigation/Navigation';
import { ScrollContainer } from '../ScrollContainer/ScrollContainer';
import { nextLevel, SURFACE_CLASS, SurfaceProvider, useSurface, type SurfaceLevel } from '../foundations/surface';
import { deprecated } from '../vocabulary';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { ScrollOwner } from '../foundations/scroll';
import type { Crumb } from '../Navigation/Navigation';

const chevron = (dir: 'left' | 'right' | 'down') => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden className="size-4">
    <path d={dir === 'left' ? 'M12 5l-5 5 5 5' : dir === 'right' ? 'M8 5l5 5-5 5' : 'M5 8l5 5 5-5'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const closeGlyph = (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3.5">
    <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/* ─────────────────────────────── ButtonGroup ─────────────────────────────── */

/**
 * The space that holds connected controls: a sunken pill track with the controls raised inside it
 * (search · filter · sort; back · forward; download · expand · close). The track means "these
 * belong together"; a single button stands alone. `glass` is the floating "island" of an app
 * window's title bar.
 */
export function ButtonGroup({ label, variant = 'sunken', className, children, ...rest }: { label: string; variant?: 'sunken' | 'glass' } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="group"
      aria-label={label}
      data-ds-component="ButtonGroup"
      className={cn(
        'inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border p-1',
        variant === 'sunken'
          ? 'border-[color:var(--sys-border)] bg-[var(--sys-surface-sunken)]'
          : 'relative border-0 ds-ring backdrop-blur-[12px] shadow-blur-container',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

/* ─────────────────────────────── Toolbar ─────────────────────────────── */

export interface ToolbarProps {
  /** The app's disc: a glyph on the app's colour. */
  appIcon?: ReactNode;
  /** CSS colour for the disc (an app colour, e.g. var(--ds-bg-surface-blue-solid-tertiary)). */
  appColor?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Breadcrumb trail instead of a title (Storage folders, a customer record). */
  path?: Crumb[];
  onBack?: () => void;
  backDisabled?: boolean;
  /** Groups in the middle/right (search, filters, primary actions), each its own ButtonGroup. */
  children?: ReactNode;
  /** Window controls, always last: close (and expand when given). */
  onClose?: () => void;
  onExpand?: () => void;
  className?: string;
}

/**
 * The strip that heads every app window: where you are on the left (the app chip, then back /
 * forward), what you can do on the right (each cluster its own island), window controls last. Same
 * layout as the appModal title bar, with every island a ButtonGroup so spacing is identical.
 */
export function Toolbar({ appIcon, appColor, title, subtitle, path, onBack, backDisabled, children, onClose, onExpand, className }: ToolbarProps) {
  return (
    <div data-ds-component="Toolbar" className={cn('flex min-h-14 w-full flex-wrap items-center gap-2', className)}>
      <ButtonGroup label="App" variant="glass" className="h-12 gap-2 pr-4">
        {appIcon && (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full text-white [&_svg]:size-4" style={{ background: appColor ?? 'var(--sys-accent)' }}>
            {appIcon}
          </span>
        )}
        {path ? (
          <Breadcrumb items={path} separator="chevron" />
        ) : (
          <span className="flex min-w-0 flex-col">
            <span className="ds-text-p-sm truncate font-semibold text-[var(--sys-ink)]">{title}</span>
            {subtitle && <span className="ds-text-p-xs truncate text-[var(--sys-ink-subtle)]">{subtitle}</span>}
          </span>
        )}
      </ButtonGroup>
      {onBack && !backDisabled && (
        <ButtonGroup label="History" variant="glass" className="h-12">
          {onBack && <Button intent="ghostGray" shape="pill" size="md" icon={chevron('left')} iconSize={16} aria-label="Back" ai={{ label: 'Back', effect: 'view' }} onClick={onBack} disabled={backDisabled} />}
        </ButtonGroup>
      )}
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">{children}</div>
      {(onClose || onExpand) && (
        <ButtonGroup label="Window" variant="glass" className="h-12">
          {onExpand && (
            <Button
              intent="ghostGray"
              shape="pill"
              iconSize={16}
              icon={
                <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-4">
                  <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              }
              aria-label="Expand window"
              ai={{ label: 'Expand window', effect: 'view' }}
              onClick={onExpand}
            />
          )}
          {onClose && <Button intent="white" shape="pill" icon={closeGlyph} iconSize={14} aria-label="Close window" ai={{ label: 'Close window', effect: 'view' }} onClick={onClose} />}
        </ButtonGroup>
      )}
    </div>
  );
}

/* ─────────────────────────────── AppWindow ─────────────────────────────── */

export interface AppLayer {
  title: ReactNode;
  onClose: () => void;
  /** Header actions of the layer (a primary button). */
  actions?: ReactNode;
  content: ReactNode;
}

export interface AppWindowProps extends Omit<ToolbarProps, 'children' | 'className'> {
  /** Toolbar groups (search, filters, actions). */
  toolbar?: ReactNode;
  children: ReactNode;
  /**
   * A page opened over the window's content, the App Store way: the content card recedes (top edge
   * fixed) and the layer slides up over it, separated by its blur shadow. One at a time.
   */
  layer?: AppLayer | null;
  /** `inline` renders in place (docs, embedding); `modal` covers the page over a scrim. */
  mode?: 'modal' | 'inline';
  open?: boolean;
  width?: number | string;
  height?: number | string;
  /** Body padding; set 0 for apps that lay out their own columns edge to edge. */
  bodyPadding?: number;
  className?: string;
}

/**
 * The one window every app opens in (Tasks, Customers, Storage, the App Store...): a frame with the
 * Toolbar on top and the app in an opaque body card. The frame has no border of its own; the body
 * card carries it, so a layered page can make it recede cleanly (the App Store rule). Inside the
 * body, group content on the darker layer with PanelCard surface="base" (the Widget Chat columns).
 */
export function AppWindow({ toolbar, children, layer, mode = 'modal', open = true, width = 1200, height = 760, bodyPadding = 20, className, ...bar }: AppWindowProps) {
  const reduce = useReducedMotion();
  const titleId = useId();
  const frame = (
    <div
      data-ds-component="AppWindow"
      role={mode === 'modal' ? 'dialog' : 'region'}
      aria-modal={mode === 'modal' || undefined}
      aria-labelledby={titleId}
      className={cn('relative flex flex-col gap-1 rounded-[32px] ds-ring bg-bg-opacity-base-quaternary p-2 shadow-depth-4 backdrop-blur-[24px]', className)}
      style={{ width, height, maxWidth: '100%' }}
    >
      <span id={titleId} className="sr-only">
        {typeof bar.title === 'string' ? bar.title : 'App window'}
      </span>
      <div className="px-1 pt-1">
        <Toolbar {...bar}>{toolbar}</Toolbar>
      </div>
      <div className="relative min-h-0 flex-1">
        <motion.div
          className="absolute inset-0 overflow-hidden rounded-[32px] ds-ring bg-bg-solid-base"
          style={{ transformOrigin: 'top center' }}
          animate={layer && !reduce ? { scaleX: 0.955, scaleY: 0.975 } : { scaleX: 1, scaleY: 1 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="h-full overflow-y-auto" style={{ padding: bodyPadding }}>
            <SurfaceProvider level={0}>
              <ScrollOwner>{children}</ScrollOwner>
            </SurfaceProvider>
          </div>
        </motion.div>
        <AnimatePresence>
          {layer && (
            <motion.div
              key="layer"
              role="dialog"
              aria-label={typeof layer.title === 'string' ? layer.title : undefined}
              className="ds-ring absolute inset-x-0 bottom-0 top-3 flex flex-col overflow-hidden rounded-[28px] bg-bg-solid-base ds-shadow-layer-flush sm-layout:top-4"
              initial={reduce ? { opacity: 0 } : { y: '100%' }}
              animate={reduce ? { opacity: 1 } : { y: 0 }}
              exit={reduce ? { opacity: 0 } : { y: '100%' }}
              transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
                <span className="ds-text-h6 min-w-0 truncate font-semibold text-[var(--sys-ink)]">{layer.title}</span>
                <div className="flex items-center gap-2">
                  {layer.actions}
                  <Button intent="white" shape="pill" size="sm" icon={closeGlyph} iconSize={14} aria-label="Close" ai={{ label: 'Close', effect: 'view' }} onClick={layer.onClose} />
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
                <SurfaceProvider level={0}>
                  <ScrollOwner>{layer.content}</ScrollOwner>
                </SurfaceProvider>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
  if (mode === 'inline') return frame;
  return (
    <AnimatePresence>
      {open && (
        <AiBlockingLayer aiLabel={typeof bar.title === 'string' ? bar.title : undefined}>
          <motion.div
            data-app-nested-modal="true"
            className="fixed inset-0 z-[2900] flex items-center justify-center bg-[var(--sys-scrim)] p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}>
              {frame}
            </motion.div>
          </motion.div>
        </AiBlockingLayer>
      )}
    </AnimatePresence>
  );
}

/* ─────────────────────────────── PanelCard / PanelStack ─────────────────────────────── */

export type PanelTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
const DISC: Record<PanelTone, string> = {
  neutral: 'bg-[var(--sys-surface-sunken)] text-[var(--sys-ink-muted)]',
  accent: 'bg-[var(--sys-accent-soft)] text-[var(--sys-accent-text)]',
  success: 'bg-[var(--ds-bg-states-success-accent-default)] text-[var(--ds-text-success-secondary)]',
  warning: 'bg-[var(--ds-bg-states-warning-accent-default)] text-[var(--ds-text-warning-secondary)]',
  danger: 'bg-[var(--ds-bg-states-error-accent-default)] text-[var(--ds-text-error-secondary)]',
};

export interface PanelCardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  /** The panel's glyph: in its title island (CardHeads title="badge") or the tone disc. */
  icon?: ReactNode;
  tone?: PanelTone;
  /** A count or total after the title ("3 orders"). */
  meta?: ReactNode;
  /** A number in a small badge after the title (the title island's `count`). */
  count?: number;
  /** The header's buttons, on the right of the title (one ButtonGroup or a small button). */
  actions?: ReactNode;
  /**
   * The body folds to the header (the title and chevron are the press target). `always` keeps the
   * fold even in a region that keeps every card open (CardHeads fold={false}), for a container whose
   * whole point is to fold (Technical details).
   */
  collapsible?: boolean | 'always';
  defaultOpen?: boolean;
  /** Controlled fold: open exactly when this is true (pair with `onOpenChange`). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * `raised`: layer 1, the card (SURFACE_CARD) on the window's base.
   * `base`: layer 2, the recessed well, e.g. a group of cards or the Widget Chat columns.
   * Without it, inside a <SurfaceScope> the card steps from the surface it sits on (raised on the
   * ground or on a well, base inside a raised card); elsewhere it is `raised`, as it always was.
   */
  surface?: 'raised' | 'base';
  padding?: number;
  /** Space between the body's blocks, px. Default 16. */
  gap?: number;
  /** A line under the title. */
  description?: ReactNode;
  /** A longer explanation behind a (?) beside the title (Help), instead of more text in the card. */
  help?: ReactNode;
  /** Choose a tooltip for one short explanation, rather than a click-open help popover. */
  helpAs?: 'popover' | 'dialog' | 'tooltip';
  /** Remembers the fold per member under this key (localStorage), with `collapsible`. */
  rememberKey?: string;
  /** Shown beside the title while folded ("3 rules on"), so a closed card still says what's in it. */
  summary?: ReactNode;
  /** Skeleton in place of the body while loading (default three lines). */
  loading?: boolean;
  skeleton?: ReactNode;
  /** The body runs to the card's edges (a list or table inside), the header keeps the padding. */
  bleed?: boolean;
  /** The body grows to the card's height (a card stretched beside a taller one), so its content can fill it. */
  fill?: boolean;
  /** Assistant's hint for the fold. */
  ai?: AiHint;
  /** `sm`: a compact panel (12px in, a smaller title), e.g. a fold inside a dialog. */
  size?: 'md' | 'sm';
  ref?: Ref<HTMLElement>;
}

const readFold = (key: string | undefined, fallback: boolean) => {
  if (!key || typeof window === 'undefined') return fallback;
  try {
    const v = window.localStorage.getItem(`ds-fold:${key}`);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
};

/**
 * THE panel (owner, 2026-11-25: one panel component for every app). A titled section inside a window
 * or a context column. Every panel has the same anatomy, set here once:
 *   header  icon + title (+ help, meta), then the header's buttons on the right, then the fold;
 *           where it sits follows the region's CardHeads (a title island 16px in from the top and
 *           24px from the left, or the plain title with the tone disc);
 *   body    its blocks one under another, `gap` apart (16px), under the header by the same 16px.
 * What goes in the body is the app's own. Layers SectionCard and FoldingCard are this card.
 */
export function PanelCard({
  title,
  icon,
  tone = 'neutral',
  meta,
  count,
  actions,
  collapsible: wantsFold,
  defaultOpen = true,
  open: controlled,
  onOpenChange,
  surface: ownSurface,
  padding: ownPadding,
  gap = 16,
  description,
  help,
  helpAs,
  rememberKey,
  summary,
  loading = false,
  skeleton,
  bleed = false,
  fill = false,
  ai,
  size = 'md',
  className,
  style,
  children,
  ref,
  ...rest
}: PanelCardProps) {
  const heads = useCardHeads();
  const grid = useContext(PanelGridContext);
  const stretched = useContext(PanelFillContext);
  const parentSurface = useSurface();
  // Explicit `surface` wins; inside a SurfaceScope the card is one step from its parent (odd levels
  // are raised, the even one is the well); with no scope it stays `raised`, exactly as before.
  const surface: 'raised' | 'base' = ownSurface ?? (parentSurface.auto && nextLevel(parentSurface.level) === 2 ? 'base' : 'raised');
  const ownLevel: SurfaceLevel = surface === 'base' ? 2 : parentSurface.auto && parentSurface.level >= 2 ? 3 : 1;
  const padding = ownPadding ?? (size === 'sm' ? 12 : 16);
  // A region that keeps every card open (CardHeads fold={false}) drops the fold, unless the card insists.
  const collapsible = wantsFold === 'always' || (!!wantsFold && heads.fold);
  const [own, setOwn] = useState(defaultOpen);
  useEffect(() => {
    if (collapsible && rememberKey && controlled === undefined) setOwn(readFold(rememberKey, defaultOpen));
  }, [collapsible, rememberKey, defaultOpen, controlled]);
  const open = collapsible ? (controlled ?? own) : true;
  const toggle = () => {
    const next = !open;
    if (controlled === undefined) {
      setOwn(next);
      if (rememberKey)
        try {
          window.localStorage.setItem(`ds-fold:${rememberKey}`, next ? '1' : '0');
        } catch {
          /* private mode: the fold just isn't remembered */
        }
    }
    onOpenChange?.(next);
  };
  const bodyId = useId();
  const toggleAi = useAiButton<HTMLButtonElement>({ ai: collapsible ? (ai ?? { label: open ? 'Collapse' : 'Expand', effect: 'view' }) : false, ariaLabel: open ? 'Collapse' : 'Expand' });
  const hasHeader = !!(title || icon || actions || collapsible);
  const badge = heads.title === 'badge';
  const bodyShown = open && (!!children || loading);
  // The card owns its inset by giving it to its parts, so nothing inside cancels it with a negative
  // margin: the header is `padding` in (a badge title is its own band, 16px from the top and 24px from
  // the sides, CardHeads); the body is `padding` in, or edge to edge with `bleed`.
  const headStyle: CSSProperties = badge ? { paddingTop: 16, paddingInline: 24 } : { paddingTop: padding, paddingInline: padding };

  const titleBlock = (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-2">
        {title && (badge ? <CardTitle className="min-w-0" icon={icon} count={count}>{title}</CardTitle> : <h3 className={cn(size === 'sm' ? 'ds-text-p-sm' : 'ds-text-p-md', 'truncate font-semibold text-[var(--sys-ink)]')}>{title}</h3>)}
        {help && <Help as={helpAs} topic={typeof title === 'string' ? title : undefined}>{help}</Help>}
        {meta && <span className="ds-text-p-xs shrink-0 text-[var(--sys-ink-subtle)]">{meta}</span>}
        {summary && !open && <span className="ds-text-p-xs min-w-0 truncate text-[var(--sys-ink-subtle)]">{summary}</span>}
      </div>
      {description && <p className="ds-text-p-sm text-text-secondary">{description}</p>}
    </div>
  );
  return (
    <section
      ref={ref as Ref<HTMLElement>}
      data-ds-component="PanelCard"
      data-open={collapsible ? open || undefined : undefined}
      className={cn(
        'flex min-w-0 flex-col',
        // A cell of a PanelGrid: a lone panel at the end of a row takes the whole row.
        grid && 'last:odd:col-span-full',
        // In a stretched PanelGrid.Item: as tall as the row.
        stretched && 'flex-1',
        surface === 'raised' ? SURFACE_CLASS.panel : SURFACE_CLASS.well,
        className
      )}
      style={{ paddingBottom: bleed && bodyShown ? 0 : padding, ...style }}
      {...rest}
    >
      {hasHeader && (
        <header
          data-panel-head=""
          className={cn('flex min-w-0 items-center gap-3', collapsible && 'cursor-pointer')}
          style={headStyle}
          // A folding panel opens and closes from anywhere on its header, not only the chevron; the
          // header's own buttons keep their own presses.
          onClick={
            collapsible
              ? event => {
                  if (!(event.target as HTMLElement).closest('[data-panel-actions], [data-panel-fold], a, input, textarea, select')) toggle();
                }
              : undefined
          }
        >
          {icon && !badge && <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4', DISC[tone])}>{icon}</span>}
          {titleBlock}
          {actions && <div data-panel-actions="" className="flex shrink-0 items-center gap-2">{actions}</div>}
          {collapsible && (
            <button
              type="button"
              ref={toggleAi.ref}
              {...toggleAi.props}
              aria-expanded={open}
              aria-controls={bodyId}
              aria-label={open ? 'Collapse' : 'Expand'}
              data-panel-fold=""
              onClick={toggle}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--sys-ink-muted)] outline-none hover:bg-[var(--ds-bg-states-gray-accent-default)] focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]"
            >
              <span className={cn('flex transition-transform duration-200', !open && '-rotate-90')}>{chevron('down')}</span>
            </button>
          )}
        </header>
      )}
      <Collapse open={bodyShown} id={bodyId} className={fill ? 'flex flex-1 flex-col' : undefined}>
        <div
          data-panel-body=""
          className={cn('flex min-w-0 flex-col', fill && 'flex-1')}
          style={{ gap, paddingTop: hasHeader ? 16 : padding, paddingInline: bleed ? 0 : padding }}
        >
          <PanelGridContext.Provider value={null}>
            <PanelFillContext.Provider value={false}>
              <SurfaceProvider level={ownLevel}>{loading ? (skeleton ?? <PanelCardSkeleton />) : children}</SurfaceProvider>
            </PanelFillContext.Provider>
          </PanelGridContext.Provider>
        </div>
      </Collapse>
    </section>
  );
}

function PanelCardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2.5">
      {['w-3/4', 'w-full', 'w-1/2'].map(w => (
        <div key={w} className={cn('h-3.5 animate-pulse rounded-full bg-[var(--ds-bg-surface-gray-fill-tertiary)] motion-reduce:animate-none', w)} />
      ))}
    </div>
  );
}

const isIconDefinition = (value: unknown): value is IconDefinition =>
  !!value && typeof value === 'object' && 'iconName' in (value as object) && 'prefix' in (value as object) && 'icon' in (value as object);

export interface SectionCardProps extends Omit<PanelCardProps, 'icon'> {
  /** A glyph node, or a Font Awesome definition (the layers kit's way). */
  icon?: ReactNode | IconDefinition;
  /** @deprecated The header's buttons: use `actions`. */
  trailing?: ReactNode;
}

/**
 * @deprecated Use PanelCard. The panel under the layers kit's name: `trailing` is PanelCard's
 * `actions`, and a Font Awesome `icon` definition is drawn as a glyph. Same card, same look.
 */
export function SectionCard({ icon, trailing, actions, ...rest }: SectionCardProps) {
  if (trailing !== undefined) deprecated('SectionCard', 'trailing', 'actions');
  return <PanelCard icon={isIconDefinition(icon) ? <FontAwesomeIcon icon={icon} /> : icon} actions={actions ?? trailing} {...rest} />;
}

export interface FoldingCardProps {
  title: ReactNode;
  /** The card's glyph, shown in its title island (CardHeads title="badge"). */
  icon?: ReactNode;
  defaultOpen?: boolean;
  /** Controlled: the card is open exactly when this is true (pair with `onOpenChange`). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** @deprecated PanelCard `rememberKey`: the open state is remembered per member under it. */
  rememberAs?: string;
  /** @deprecated PanelCard `actions`: something before the chevron (a count, a badge). */
  trailing?: ReactNode;
  className?: string;
  /** `sm`: a compact fold (a fold inside a dialog). */
  size?: 'md' | 'sm';
  /** @deprecated PanelCard `collapsible="always"`: keeps the fold even where panels stay open. */
  alwaysFold?: boolean;
  /** The title row's Assistant hint; it opens and closes a view, so `{ effect: 'view' }` by default. */
  ai?: AiHint;
  children: ReactNode;
}

/**
 * @deprecated Use `<PanelCard collapsible defaultOpen={false}>`. A PanelCard preset whose body folds
 * to its title row, closed by default: `rememberAs` is `rememberKey`, `trailing` is `actions`,
 * `alwaysFold` is `collapsible="always"`.
 */
export function FoldingCard({ title, icon, defaultOpen = false, open, onOpenChange, rememberAs, trailing, className, ai, size, alwaysFold = false, children }: FoldingCardProps) {
  return (
    <PanelCard
      data-unfold-slot=""
      data-ds-component="FoldingCard"
      data-layer="section-card"
      title={title}
      icon={icon}
      actions={trailing}
      collapsible={alwaysFold ? 'always' : true}
      defaultOpen={defaultOpen}
      open={open}
      onOpenChange={onOpenChange}
      rememberKey={rememberAs}
      ai={ai}
      size={size}
      className={className}
    >
      {children}
    </PanelCard>
  );
}

/** Set by PanelGrid for its own cells (a PanelCard or PanelGrid.Item placed straight in it). */
const PanelGridContext = createContext<{ align: 'start' | 'stretch' } | null>(null);
/** Set by a stretched PanelGrid.Item: the PanelCards in it grow to the row's height. */
const PanelFillContext = createContext(false);

export interface PanelGridItemProps extends HTMLAttributes<HTMLDivElement> {
  /** `full` takes the whole row. Default `auto`: one column, or the whole row when it is the lone last one. */
  span?: 'auto' | 'full';
  children?: ReactNode;
}

/**
 * One cell of a PanelGrid holding more than a single PanelCard (two cards stacked, a card and its
 * note). In a `stretch` grid it is as tall as its row and the PanelCards in it share that height.
 */
export function PanelGridItem({ span = 'auto', className, children, ...rest }: PanelGridItemProps) {
  const grid = useContext(PanelGridContext);
  const stretch = grid?.align === 'stretch';
  return (
    <div
      data-ds-component="PanelGridItem"
      className={cn('min-w-0', span === 'full' ? 'col-span-full' : 'last:odd:col-span-full', stretch && 'flex flex-col', className)}
      {...rest}
    >
      <PanelGridContext.Provider value={null}>
        <PanelFillContext.Provider value={stretch}>{children}</PanelFillContext.Provider>
      </PanelGridContext.Provider>
    </div>
  );
}

/** Cells that place themselves: PanelGrid.Item always; a bare PanelCard in a grid that doesn't stretch. */
const placesItself = (node: ReactNode, align: 'start' | 'stretch') =>
  isValidElement(node) && (node.type === PanelGridItem || (align === 'start' && node.type === PanelCard));

/**
 * Panels side by side (owner, 2026-11-25): two equal columns when the column is wide enough for two
 * of `min` px, one otherwise; a lone panel at the end of a row takes the whole row. `align="start"`
 * keeps each panel as tall as its content (the default; never pad a short panel out), `stretch`
 * makes a row's panels as tall as the tallest (a pair that should match).
 *
 * Its cells are PanelCards, or `PanelGrid.Item`s for a cell that holds more than one card. Each
 * places itself from context; nothing is styled from outside. Other children (a plain div) still get
 * the old cell rules, for screens not yet moved to PanelGrid.Item.
 */
export function PanelGrid({ min = 300, align = 'start', className, children, ...rest }: { min?: number; align?: 'start' | 'stretch'; className?: string; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const legacy = Children.toArray(children).some(child => !placesItself(child, align));
  return (
    <div
      data-ds-component="PanelGrid"
      className={cn(
        'grid min-w-0 gap-4 empty:hidden',
        align === 'stretch' ? 'items-stretch' : 'items-start',
        // Legacy cells (plain elements): the rules a PanelGrid.Item now applies to itself.
        legacy && '[&>*:last-child:nth-child(odd)]:col-span-full [&>*]:min-w-0',
        legacy && align === 'stretch' && '[&>*]:flex [&>*]:flex-col [&>*>*]:flex-1',
        className
      )}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(max(${min}px, calc((100% - 16px) / 2)), 1fr))` }}
      {...rest}
    >
      <PanelGridContext.Provider value={legacy ? null : { align }}>{children}</PanelGridContext.Provider>
    </div>
  );
}
PanelGrid.Item = PanelGridItem;

/** A column of PanelCards on the darker layer, 8px apart (the customer panel beside a conversation). */
export interface PanelStackProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  children: ReactNode;
  width?: number;
  /** Draws the card ring around the stack, so it reads as a container on a ground of the same colour. */
  framed?: boolean;
  /**
   * The stack scrolls inside its own box (give it a height), as a ScrollContainer: the padding is
   * inside the scroll, so the cards run under its edges with no gap at the top or bottom.
   */
  scroll?: boolean;
  /** The card shadow around the stack (with `scroll`): a container standing on the window body. */
  elevated?: boolean;
  /** Classes for the scrolling content (with `scroll`), e.g. room at the foot for a floating island. */
  contentClassName?: string;
  ref?: Ref<HTMLDivElement>;
}

export function PanelStack({ className, children, width, framed = false, scroll = false, elevated = false, contentClassName, style, ref, ...rest }: PanelStackProps) {
  const shell = cn('min-w-0 rounded-[32px] bg-bg-solid-base', framed && 'relative ds-ring');
  const stack = 'flex min-w-0 flex-col gap-2 p-2';
  const box = width ? { width, ...style } : style;
  // The stack is the ground (level 0) its cards stand on.
  if (!scroll)
    return (
      <div ref={ref} data-ds-component="PanelStack" className={cn(shell, stack, className)} style={box} {...rest}>
        <SurfaceProvider level={0}>{children}</SurfaceProvider>
      </div>
    );
  return (
    <ScrollContainer ref={ref} data-panel-stack="" framed={framed} elevated={elevated} className={className} style={box} contentClassName={contentClassName} {...rest}>
      {children}
    </ScrollContainer>
  );
}

/* ─────────────────────────────── Sidebar ─────────────────────────────── */

export interface SidebarItem {
  id: string;
  label: string;
  icon?: ReactNode;
  /**
   * A small drawing of what the view holds (a `SettingsThumbnail`), shown instead of the icon: the row grows
   * to fit it and its label is set larger (added for Analytics, 2026-12-03, like the Contact Center settings rail).
   */
  thumbnail?: ReactNode;
  count?: number;
  /**
   * The view's own sections (added for Analytics, 2026-12-02): shown indented under the item while it is the
   * open one, like an outline. Pressing one calls `onChildSelect`; `childValue` marks the section in view.
   */
  children?: { id: string; label: string }[];
}
export interface SidebarGroup {
  label?: string;
  items: SidebarItem[];
}

/** In-app navigation for apps with four or more views (fewer: Tabs in the toolbar). */
export function Sidebar({ groups, value, onValueChange, label, className, childValue, onChildSelect }: {
  groups: SidebarGroup[];
  value: string;
  onValueChange: (id: string) => void;
  label: string;
  className?: string;
  /** The open item's section in view (its `children`). */
  childValue?: string | null;
  onChildSelect?: (itemId: string, childId: string) => void;
}) {
  return (
    <nav aria-label={label} data-ds-component="Sidebar" className={cn('flex w-60 shrink-0 flex-col gap-4', className)}>
      {groups.map((g, gi) => (
        <div key={gi} className="flex flex-col gap-0.5">
          {g.label && <div className="ds-text-p-xs px-3 pb-1 font-semibold text-[var(--sys-ink-subtle)]">{g.label}</div>}
          {g.items.map(it => (
            // With thumbnails each item is a container: a border on hover, and around the open item together with
            // its unfolded sections (the border grows with them).
            <div key={it.id}
              className={cn('flex flex-col',
                it.thumbnail && 'rounded-[22px] border p-0.5 transition-[border-color,background-color] duration-200 motion-reduce:transition-none',
                it.thumbnail && (it.id === value ? 'border-[var(--ds-stroke-default-solid-secondary)] bg-[var(--ds-bg-states-gray-accent-focus)]' : 'border-transparent hover:border-[var(--ds-stroke-default-solid-tertiary)]'))}>
              <SidebarLink item={it} active={it.id === value} onSelect={() => onValueChange(it.id)} />
              <Collapse open={it.id === value && !!it.children?.length}>
                <div role="list" aria-label={`${it.label} sections`} className={cn('flex flex-col gap-0.5 border-l border-[var(--ds-stroke-default-solid-tertiary)] py-1 pl-2', it.thumbnail ? 'ml-[31px]' : 'ml-[22px]')}>
                  {it.children?.map(c => (
                    <SidebarSubLink key={c.id} label={c.label} large={!!it.thumbnail} active={c.id === childValue} onSelect={() => onChildSelect?.(it.id, c.id)} />
                  ))}
                </div>
              </Collapse>
            </div>
          ))}
        </div>
      ))}
    </nav>
  );
}

function SidebarSubLink({ label, active, large, onSelect }: { label: string; active: boolean; large: boolean; onSelect: () => void }) {
  const ai = useAiButton<HTMLButtonElement>({ ai: { label: `Go to ${label}`, effect: 'view' }, children: label });
  return (
    <button
      type="button"
      role="listitem"
      ref={ai.ref}
      {...ai.props}
      aria-current={active ? 'location' : undefined}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center rounded-full px-3 text-left outline-none transition-colors duration-150',
        large ? 'ds-text-p-sm h-8' : 'ds-text-p-xs h-8',
        active ? 'font-semibold text-[var(--sys-ink)]' : 'font-medium text-[var(--sys-ink-subtle)] hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-[var(--sys-ink)]',
        'focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]'
      )}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

/* ─────────────────────────────── PageSection ─────────────────────────────── */

export interface PageSectionProps {
  /** The anchor an outline or a search result jumps to. */
  id?: string;
  title: ReactNode;
  /** One short line under the title. */
  description?: ReactNode;
  /** The longer explanation, behind a (?) beside the title. */
  help?: ReactNode;
  icon?: ReactNode;
  /** Buttons on the right of the title (a switch, a column picker). */
  actions?: ReactNode;
  /** Briefly marks the section (it was just jumped to). */
  highlighted?: boolean;
  className?: string;
  children: ReactNode;
  ref?: Ref<HTMLElement>;
}

/**
 * A named part of a long page (added for Analytics, 2026-12-02): a title row (icon, title, one line, help,
 * actions) over the section's panels, so a page of many panels reads as a few groups. The panels inside need
 * no title of their own when the section already names them.
 */
export function PageSection({ id, title, description, help, icon, actions, highlighted = false, className, children, ref }: PageSectionProps) {
  const reduced = useReducedMotion() ?? false;
  return (
    <section ref={ref} id={id} aria-label={typeof title === 'string' ? title : undefined} data-ds-component="PageSection" className={cn('relative flex min-w-0 scroll-mt-4 flex-col gap-3', className)}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-1">
        {icon && <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--ds-bg-surface-gray-fill-quaternary)] text-[var(--ds-text-default-secondary)] [&_svg]:size-4">{icon}</span>}
        <div className="flex min-w-[min(100%,12rem)] flex-1 basis-0 flex-col">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="ds-text-p-md min-w-0 truncate font-semibold text-text-primary">{title}</h3>
            {help && <Help as="tooltip" topic={typeof title === 'string' ? title : undefined}>{help}</Help>}
          </div>
          {description && <p className="ds-text-p-xs truncate text-text-tertiary">{description}</p>}
        </div>
        {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
      <AnimatePresence>
        {highlighted && (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute -inset-2 rounded-[32px] border-2 border-[var(--ds-stroke-indigo-solid-primary)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: reduced ? 1 : [0, 1, 0.6, 1] }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.14 : 0.9 }}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

function SidebarLink({ item, active, onSelect }: { item: SidebarItem; active: boolean; onSelect: () => void }) {
  const ai = useAiButton<HTMLButtonElement>({ ai: { effect: 'view' }, children: item.label });
  return (
    <button
      type="button"
      ref={ai.ref}
      {...ai.props}
      aria-current={active ? 'page' : undefined}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-3 px-3 text-left outline-none transition-colors duration-150',
        item.thumbnail ? 'ds-text-p-sm rounded-[18px] py-1' : 'ds-text-p-sm h-10 rounded-full [&_svg]:size-4',
        // With a thumbnail the open item's fill is on its container (it runs down its sections), not on the row.
        active ? cn('font-semibold text-[var(--sys-ink)]', !item.thumbnail && 'bg-[var(--ds-bg-states-gray-accent-hover)]') : 'font-medium text-[var(--sys-ink-muted)] hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-[var(--sys-ink)]',
        'focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]'
      )}
    >
      {item.thumbnail ?? (item.icon && <span className={cn('flex shrink-0', active ? 'text-[var(--sys-ink)]' : 'text-[var(--sys-ink-subtle)]')}>{item.icon}</span>)}
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.count !== undefined && <span className="ds-text-p-xs rounded-full bg-[var(--sys-surface)] px-2 py-0.5 font-semibold tabular-nums text-[var(--sys-ink-muted)] [box-shadow:var(--sys-shadow-card)]">{item.count}</span>}
    </button>
  );
}
