'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import { useLayoutEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { InIslandContext } from './islandContext';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useAiButton } from '@/components/ui/aiShell';
import { AutoWidth, SlideSwap, SPRING, slideVariants } from '../motion';
import type { MotionDirection } from '../motion';
import { Badge } from '../Badge/Badge';
import { usePublishChrome } from '../Layers/chrome';
import { nextLevel, SurfaceProvider, useSurface, type SurfaceLevel } from '../foundations/surface';
import { deprecated } from '../vocabulary';

/*
  The website's layers, as components. These are the exact classes the dashboard already uses
  (components/agents/surfaces.ts, BlurContainer, appModal), so anything built on them looks like
  the rest of the site:

    ground   the grey page (bg-solid-base)
    window   an unblurred theme tint with a gradient edge
    card     layer 1: white, gradient edge, 24px corners, depth-3 (SURFACE_CARD)
    well     layer 2: a recessed grey container inside a card (SURFACE_WELL)
    pill     layer 3: one raised row inside a well (SURFACE_PILL); `quiet` one level deeper
    island   a pill outline holding a title or buttons (no fill of its own)

  The gradient edge is the system's `ds-ring` (tokens/semantic.css), the same ring as the global
  `border-gradient-v2` without its forced `position: relative` / `border: none !important`: a layer
  with a ring is `relative` here, and a caller's `absolute` / `fixed` simply wins (no `!` needed).

  Each layer tells what it holds which surface it is (foundations/surface.tsx): ground 0, card 1,
  well 2, pill 3. Without `level`, a Surface takes the step after its parent's.

  Rule of thumb (app-layering rules): a lighter surface holds containers on the darker layer; every
  content block gets its own container; never nest two cards directly.
*/

export type LayerLevel = 'ground' | 'window' | 'card' | 'well' | 'pill' | 'pillQuiet' | 'island';

const LEVEL: Record<LayerLevel, string> = {
  ground: 'bg-bg-solid-base',
  window: 'relative rounded-[var(--ds-radius-max)] ds-ring bg-[var(--sys-shell-tint)]',
  card: 'relative rounded-4xl ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-raised)]',
  well: 'relative rounded-3xl ds-ring bg-[var(--sys-well-fill)]',
  pill: 'relative rounded-full ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-raised)]',
  pillQuiet: 'rounded-full border border-stroke-secondary bg-bg-solid-primary [box-shadow:var(--sys-shadow-card)]',
  // An island is its gradient edge only: no fill, no tint, no shadow, wherever it stands (owner, 2026-12-01).
  island: 'relative rounded-full ds-ring',
};

/** The surface level each layer is, for the parts inside it (window and island hold no surface of their own). */
const SURFACE_OF: Partial<Record<LayerLevel, SurfaceLevel>> = { ground: 0, card: 1, well: 2, pill: 3, pillQuiet: 3 };
/** The layer a Surface without `level` draws, one step after its parent. */
const LAYER_AT: Record<SurfaceLevel, LayerLevel> = { 0: 'ground', 1: 'card', 2: 'well', 3: 'pill' };

export interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  /** The layer. Without it: the step after the surface it sits on (card on the ground, well in a card, pill in a well). */
  level?: LayerLevel;
  /** `compact` is an 8px corner for an inset block with 16px parent padding. */
  radius?: 'default' | 'compact';
  /** Renders as another element (section, aside, header...). */
  as?: 'div' | 'section' | 'aside' | 'header' | 'nav' | 'main' | 'footer';
  padding?: number | string;
  /** Draws the gradient edge outside the box instead of inside (title-bar islands). */
  outset?: boolean;
  ref?: Ref<HTMLDivElement>;
}

/** One layer of the interface. Pick the level; spacing and content are yours. */
export function Surface({ level: own, as = 'div', radius = 'default', padding, outset = false, className, style, children, ref, ...rest }: SurfaceProps) {
  const parent = useSurface();
  const level = own ?? LAYER_AT[nextLevel(parent.level)];
  const Tag = as as 'div';
  const s: CSSProperties | undefined = padding !== undefined ? { padding, ...style } : style;
  const surface = SURFACE_OF[level];
  return (
    <Tag ref={ref} data-ds-component="Surface" data-ds-layer={level} className={cn(outset ? LEVEL[level].replace('ds-ring', 'ds-ring-outset') : LEVEL[level], radius === 'compact' && 'rounded-[var(--ds-radius-sm)]', className)} style={s} {...rest}>
      {surface === undefined ? children : <SurfaceProvider level={surface}>{children}</SurfaceProvider>}
    </Tag>
  );
}

/** Island height: `md` 48px, `sm` 40px, `auto` hugs its contents (a 32px button + the inset). */
export type IslandSize = 'sm' | 'md' | 'auto';
/**
 * Island inset and gap: `none`, `xs` 4px, `sm` 6px, `md` 8px. Inset `text` is 6px with 16px before a
 * leading label (a save bar: "3 unsaved changes [Discard] [Save]"); `label` is 6px top and bottom,
 * 16px each side (an island holding only a title).
 */
export type IslandSpace = 'none' | 'xs' | 'sm' | 'md';
export type IslandPad = IslandSpace | 'text' | 'label';

const ISLAND_HEIGHT: Record<IslandSize, string> = { md: 'h-12', sm: 'h-10', auto: 'h-auto' };
const ISLAND_PAD: Record<IslandPad, string> = { none: 'p-0', xs: 'p-1', sm: 'p-1.5', md: 'p-2', text: 'py-1.5 pl-4 pr-1.5', label: 'px-4 py-1.5' };
const ISLAND_GAP: Record<IslandSpace, string> = { none: 'gap-0', xs: 'gap-1', sm: 'gap-1.5', md: 'gap-2' };
const ISLAND_ALIGN = { start: 'items-start', center: 'items-center', end: 'items-end' } as const;
const ISLAND_JUSTIFY = { start: 'justify-start', center: 'justify-center', end: 'justify-end' } as const;

export interface IslandProps extends HTMLAttributes<HTMLDivElement> {
  /**
   * Use a span when the island sits inside an existing control, with no interactive children; a
   * button when the whole island is the control (a pressable name card).
   */
  as?: 'div' | 'span' | 'button';
  /** With `as="button"`. */
  disabled?: boolean;
  /** `md` 48px (default), `sm` 40px, `auto` hugs what it holds. */
  size?: IslandSize;
  /** Inset. Left out: `sm` (6px) for md / auto, `xs` (4px) for sm. */
  pad?: IslandPad;
  /** Space between what it holds. Default `xs` (4px). */
  gap?: IslandSpace;
  /** Cross-axis alignment of what it holds (default `center`). */
  align?: keyof typeof ISLAND_ALIGN;
  /** Main-axis alignment (default `start`). */
  justify?: keyof typeof ISLAND_JUSTIFY;
  /** `col` stacks what it holds (a vertical tray). Default `row`. */
  direction?: 'row' | 'col';
  /** Draws the gradient edge just outside the box (an island over a busy picture). */
  outset?: boolean;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * A pill outline (its gradient edge, no fill, tint or shadow) holding a title or a few buttons: the "islands" of a window's title bar and
 * footer. Size, inset, gap and alignment are presets (never height or padding overrides from outside). In
 * AppToolbar, islands hug their contents with a 4px inset (tokens/semantic.css).
 */
export function Island({ as = 'div', size = 'md', pad, gap = 'xs', align = 'center', justify = 'start', direction = 'row', outset = false, className, children, ...rest }: IslandProps) {
  const inset = pad ?? (size === 'sm' ? 'xs' : 'sm');
  const Tag = as as 'div';
  return (
    <Tag
      {...(as === 'button' ? { type: 'button' } : null)}
      data-ds-component="Island"
      data-ds-layer="island"
      className={cn(
        outset ? LEVEL.island.replace('ds-ring', 'ds-ring-outset') : LEVEL.island,
        'flex shrink-0',
        direction === 'col' && 'flex-col',
        ISLAND_ALIGN[align],
        justify !== 'start' && ISLAND_JUSTIFY[justify],
        ISLAND_GAP[gap],
        ISLAND_PAD[inset],
        ISLAND_HEIGHT[size],
        className
      )}
      {...rest}
    >
      <InIslandContext.Provider value>{children}</InIslandContext.Provider>
    </Tag>
  );
}

/**
 * The header band at the top of a scrolling panel: frosted with no tint of its own, so the content
 * scrolling up under it shows through blurred; at rest the first container sits below it, crisp. It sits `absolute top-0` over a scroll area and publishes its measured height as `--ds-chrome-top` on that
 * scroll area (its sibling marked `data-scroll-root`, else the one that scrolls, else its parent),
 * which pads by `var(--ds-chrome-top, 0px)`. Never type the clearance.
 */
export function BlurBand({ className, children }: { className?: string; children: ReactNode }) {
  const band = useRef<HTMLDivElement>(null);
  usePublishChrome(band, 'top');
  return (
    <div ref={band} data-chrome-band="top" className={cn('header-backdrop-blur pointer-events-none absolute inset-x-0 top-0 z-10 rounded-t-[inherit] p-4', className)}>
      <div className="pointer-events-auto relative flex items-center gap-3">{children}</div>
    </div>
  );
}

export interface TitleDiscProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'color'> {
  icon: ReactNode;
  /** The disc's fill, a Tailwind bg class: the app's identity colour (default the primary indigo). */
  iconBg?: string;
  /** The glyph's colour, a Tailwind text class (default white). */
  iconFg?: string;
  /** @deprecated Use `iconBg`. */
  color?: string;
  /** `md` 32px disc with a 16px glyph (default), `sm` 24px with a 12px glyph (the app name card in a toolbar). */
  size?: 'md' | 'sm';
}

/** A coloured disc with an app or section glyph, as in the title island of every app window. */
export function TitleDisc({ icon, iconBg, iconFg, color, size = 'md', className, ...rest }: TitleDiscProps) {
  if (color !== undefined) deprecated('TitleDisc', 'color', 'iconBg');
  return (
    <span
      data-ds-component="TitleDisc"
      className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full text-generic-white transition-colors duration-200', size === 'sm' ? 'size-6 [&_svg]:size-3' : 'size-8 [&_svg]:size-4', iconBg ?? color ?? 'bg-primary-shades-base', iconFg, className)}
      {...rest}
    >
      {icon}
    </span>
  );
}

const textOf = (n: ReactNode): string => (typeof n === 'string' || typeof n === 'number' ? String(n) : '');

/** One step of a window's path (Customer Center › All Customers › Nika). */
export interface TitleCrumb {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  /** `active` the current step, `muted` an ancestor you can go back to, `default` neither. */
  tone?: 'default' | 'muted' | 'active';
  /**
   * Goes back up to this step (Assistant sees it as a "view" press). Every step before the last has one:
   * in AppToolbar the parent step falls back to Back, deeper steps need their own.
   */
  onClick?: () => void;
  /** Keeps the step visible but not pressable for now (a save in progress blocks Back). */
  disabled?: boolean;
  /**
   * Draws a clickable step itself, around the system's label (an app that registers its steps with
   * Assistant its own way: `render: label => <MyAiScope …>{label}</MyAiScope>`). Replaces the default button.
   */
  render?: (label: ReactNode) => ReactNode;
}

function CrumbLabel({ crumb }: { crumb: TitleCrumb }) {
  const tone = crumb.tone ?? 'default';
  const pressable = !!crumb.onClick && !crumb.disabled;
  const ai = useAiButton<HTMLButtonElement>({ ai: crumb.onClick ? { effect: 'view' } : false, children: crumb.label });
  const cls = cn(
    'min-w-0 truncate leading-tight transition-colors duration-150',
    tone === 'muted' ? 'text-text-tertiary' : tone === 'active' ? 'font-semibold text-text-primary' : 'text-text-secondary',
    crumb.onClick && 'outline-none focus-visible:underline',
    pressable && 'cursor-pointer hover:text-text-primary'
  );
  if (crumb.render) return <>{crumb.render(<span className={cls}>{crumb.label}</span>)}</>;
  return crumb.onClick ? (
    <button type="button" ref={ai.ref} {...ai.props} data-key={crumb.id} disabled={crumb.disabled} onClick={crumb.onClick} className={cls}>
      {crumb.label}
    </button>
  ) : (
    <span data-key={crumb.id} className={cls}>
      {crumb.label}
    </span>
  );
}

/**
 * The steps of a path, in the title island. A step arriving (going deeper) rises from below, one
 * leaving (going back) drops away; the island springs to its new width. Below md only the current
 * step shows, as before.
 */
function PathSteps({ path, direction, markFirst, compact = false }: { path: TitleCrumb[]; direction: MotionDirection; markFirst: boolean; compact?: boolean }) {
  const reduced = useReducedMotion() ?? false;
  const v = reduced ? { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } } : slideVariants;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <AnimatePresence initial={false} mode="popLayout" custom={direction}>
        {path.flatMap((c, i) => {
          const last = i === path.length - 1;
          const step = (
            <motion.span
              key={c.id}
              custom={direction}
              layout="position"
              variants={v}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ layout: SPRING.smooth, y: SPRING.smooth, opacity: { duration: 0.16 } }}
              data-surface-label={markFirst && i === 0 ? '' : undefined}
              className={cn('min-w-0 items-center gap-2 whitespace-nowrap', last ? 'flex' : 'hidden md-layout:flex')}
            >
              {c.icon && <span className={cn('flex shrink-0 text-text-tertiary', compact ? '[&_svg]:size-3.5' : '[&_svg]:size-4')}>{c.icon}</span>}
              <CrumbLabel crumb={c} />
            </motion.span>
          );
          if (i === 0) return [step];
          return [
            <motion.span
              key={`sep-${c.id}`}
              custom={direction}
              layout="position"
              variants={v}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ layout: SPRING.smooth, y: SPRING.smooth, opacity: { duration: 0.16 } }}
              aria-hidden
              className="hidden shrink-0 px-1 text-text-tertiary md-layout:inline-flex"
            >
              <svg viewBox="0 0 20 20" fill="none" className={compact ? 'size-3.5' : 'size-4'}>
                <path d="M8 5l5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </motion.span>,
            step,
          ];
        })}
      </AnimatePresence>
    </span>
  );
}

export interface TitleIslandProps {
  icon?: ReactNode;
  /** The disc's fill, a Tailwind bg class (default the primary indigo). */
  iconBg?: string;
  /** The glyph's colour, a Tailwind text class (default white). */
  iconFg?: string;
  /** @deprecated Use `iconBg`. */
  color?: string;
  /** A path in place of a single title: the steps show with chevrons between them. */
  path?: TitleCrumb[];
  title?: ReactNode;
  /** The title as an inset item in a ToolbarIsland, rather than its own floating island. */
  variant?: 'island' | 'card';
  subtitle?: ReactNode;
  className?: string;
  /**
   * Which way a change of title moves: `forward` (a panel opened: the old title slides up, the new
   * rises from below) or `back`. AppWindowModal passes it from its depth.
   */
  direction?: MotionDirection;
  /** What identifies the current title when it is not plain text (defaults to the title's text). */
  titleKey?: string;
  /** Marks the disc and the title for the window's open / close flight (only the app's own name). */
  markAppName?: boolean;
  /**
   * The title takes the room it is given and ends in an ellipsis when that is too little (a phone
   * header), instead of springing to its text's width.
   */
  fluid?: boolean;
  /** A count in a small badge after the title ("Changes 3"), in place of a "3 changes" subtitle. */
  count?: number;
  /** Only the disc shows (the title is read out, not drawn): the app name card in a phone header. Needs an `icon`. */
  iconOnly?: boolean;
}

/** The small number badge after a title (TitleIsland `count`). */
function TitleCount({ count }: { count: number }) {
  return (
    <Badge variant="accent" tone="neutral" size="sm" className="shrink-0 tabular-nums">
      {count.toLocaleString()}
    </Badge>
  );
}

/**
 * The title island: disc, title, optional subtitle (the left of every window's title bar). When the
 * title changes (an app's name becoming the open record's), the island springs to the new width, so
 * the islands beside it slide, and the text slides out and in with the direction of the change.
 */
export function TitleIsland({ icon, iconBg, iconFg, color, path, title, subtitle, className, direction = 'forward', titleKey, markAppName = false, fluid = false, count, variant = 'island', iconOnly: iconOnlyProp = false }: TitleIslandProps) {
  const iconOnly = iconOnlyProp && !!icon;
  if (color !== undefined) deprecated('TitleIsland', 'color', 'iconBg');
  const key = titleKey ?? `${textOf(title)}|${textOf(subtitle)}`;
  // The card is the app name in a toolbar: 32px tall so its island matches the other 40px islands.
  const card = variant === 'card';
  const titleText = cn('truncate font-semibold leading-tight text-text-primary', card && 'ds-text-p-sm');
  const contents = (
    <>
      {icon && (
        <TitleDisc
          iconBg={iconBg ?? color}
          iconFg={iconFg}
          size={card ? 'sm' : 'md'}
          data-surface-disc={markAppName ? '' : undefined}
          icon={
            path ? (
              icon
            ) : (
              <SlideSwap id={key} direction={direction} className="items-center justify-center">
                {icon}
              </SlideSwap>
            )
          }
        />
      )}
      {iconOnly ? (
        <span className="sr-only">{title}</span>
      ) : fluid ? (
        <span className="flex min-w-0 flex-1">
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-1.5">
              <span data-surface-label={markAppName ? '' : undefined} className={titleText}>
                {title}
              </span>
              {count !== undefined && <TitleCount count={count} />}
            </span>
            {subtitle && <span className="ds-text-p-xs truncate text-text-tertiary">{subtitle}</span>}
          </span>
        </span>
      ) : (
      <AutoWidth className="min-w-0 max-w-full">
        <span className="inline-flex min-w-0">
        {path ? (
          <PathSteps path={path} direction={direction} markFirst={markAppName} compact={card} />
        ) : (
        <SlideSwap id={key} direction={direction}>
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-1.5">
              <span data-surface-label={markAppName ? '' : undefined} className={titleText}>
                {title}
              </span>
              {count !== undefined && <TitleCount count={count} />}
            </span>
            {subtitle && <span className="ds-text-p-xs truncate text-text-tertiary">{subtitle}</span>}
          </span>
        </SlideSwap>
        )}
        </span>
      </AutoWidth>
      )}
    </>
  );
  return variant === 'card' ? (
    <div data-ds-component="TitleIsland" data-variant="card"
      data-icon-only={iconOnly || undefined}
      className={cn('flex min-h-8 min-w-0 items-center gap-2 rounded-full border border-[color:var(--sys-border-control)] bg-[var(--sys-surface)] [box-shadow:var(--sys-shadow-card)] ds-text-p-sm', iconOnly ? 'shrink-0 p-[3px]' : 'py-px ps-[3px] pe-3', className)}>
      {contents}
    </div>
  ) : <Island data-ds-component="TitleIsland" gap="md" className={className}>{contents}</Island>;
}

/**
 * The frosted band at the bottom of a scrolling panel, holding its actions on a glass island (the
 * layers ActionIsland footer). Content scrolls under it; give the scroll area matching bottom padding.
 */
/** Whether a footer island holds anything a person can see or press (a portalled island slot is often empty). */
function holdsContent(node: HTMLElement): boolean {
  return !!node.textContent?.trim() || !!node.querySelector('button, a[href], input, select, textarea, img, svg, [role="button"]');
}

/**
 * The floating footer island (Save / Cancel) over a body's foot. It shows only while it holds
 * something: an empty island slot (an app's island with nothing to say) draws nothing and takes no
 * room. `onHeight` reports the room it needs (0 when empty), so the body clears exactly that and no
 * more (`useFooterClearance`): no shell reserves a fixed band any longer (owner, 2026-11-26).
 */
export function FooterBand({ className, children, onHeight, surface = 'ground', variant = 'actions' }: {
  className?: string; children: ReactNode; onHeight?: (height: number) => void; surface?: 'ground' | 'none'; variant?: 'actions' | 'composer';
}) {
  const band = useRef<HTMLDivElement>(null);
  const island = useRef<HTMLDivElement>(null);
  const [filled, setFilled] = useState(true);
  // Also published as `--ds-chrome-bottom` on the scroll root it floats over (0 while empty).
  usePublishChrome(band, 'bottom');
  useLayoutEffect(() => {
    const node = island.current;
    const outer = band.current;
    if (!node || !outer) return;
    const check = () => setFilled(holdsContent(node));
    const report = () => onHeight?.(outer.offsetHeight);
    check();
    report();
    const mutation = new MutationObserver(check);
    mutation.observe(node, { childList: true, subtree: true, characterData: true });
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(report) : null;
    resize?.observe(outer);
    return () => {
      mutation.disconnect();
      resize?.disconnect();
      onHeight?.(0);
    };
  }, [onHeight]);
  const composer = variant === 'composer';
  return (
    <div ref={band} data-footer-band="" data-variant={variant} className={cn(
      'pointer-events-none absolute inset-x-0 bottom-0 z-10 rounded-b-[inherit] p-3',
      composer ? 'footer-backdrop-blur' : surface === 'ground' && 'bg-bg-solid-base',
      !filled && 'hidden', className,
    )}>
      <div ref={island} className={cn('pointer-events-auto relative flex justify-center', composer && 'min-w-0')}>
        {composer ? children : <Island size="auto" gap="sm">{children}</Island>}
      </div>
    </div>
  );
}

/** The room a body leaves at its foot for its FooterBand: its measured height, 0 while it is empty. */
export function useFooterClearance() {
  const [clearance, setClearance] = useState(0);
  return { clearance, onHeight: setClearance };
}

/**
 * Layer 1 inside a window body: a white card holding one block of content (a form, a list, a
 * summary), with an optional heading. Lists inside it go in a `Surface level="well"` of pills.
 */
export function Section({ title, description, action, className, children }: { title?: ReactNode; description?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Surface level="card" as="section" data-ds-component="Section" className={cn('flex flex-col gap-4 p-5', className)}>
      {(title || action) && (
        <div className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {title && <h3 className="ds-text-p-md font-semibold text-text-primary">{title}</h3>}
            {description && <p className="ds-text-p-sm text-text-secondary">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </Surface>
  );
}

/** Layer 3: one row inside a well (SURFACE_PILL with the standard 48px row). */
export function Pill({ quiet, className, children, ...rest }: { quiet?: boolean; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div data-ds-layer={quiet ? 'pillQuiet' : 'pill'} className={cn(quiet ? LEVEL.pillQuiet : LEVEL.pill, 'ds-text-p-sm flex h-12 items-center gap-2 px-4', className)} {...rest}>
      {children}
    </div>
  );
}
