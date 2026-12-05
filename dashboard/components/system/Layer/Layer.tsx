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
export type LayerLevel = 'ground' | 'window' | 'card' | 'well' | 'pill' | 'pillQuiet' | 'island';
const LEVEL: Record<LayerLevel, string> = {
    ground: 'bg-bg-solid-base',
    window: 'relative rounded-[var(--ds-radius-max)] ds-ring bg-[var(--sys-shell-tint)]',
    card: 'relative rounded-4xl ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-raised)]',
    well: 'relative rounded-3xl ds-ring bg-[var(--sys-well-fill)]',
    pill: 'relative rounded-full ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-raised)]',
    pillQuiet: 'rounded-full border border-stroke-secondary bg-bg-solid-primary [box-shadow:var(--sys-shadow-card)]',
    island: 'relative rounded-full ds-ring',
};
const SURFACE_OF: Partial<Record<LayerLevel, SurfaceLevel>> = { ground: 0, card: 1, well: 2, pill: 3, pillQuiet: 3 };
const LAYER_AT: Record<SurfaceLevel, LayerLevel> = { 0: 'ground', 1: 'card', 2: 'well', 3: 'pill' };
export interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
    level?: LayerLevel;
    radius?: 'default' | 'compact';
    as?: 'div' | 'section' | 'aside' | 'header' | 'nav' | 'main' | 'footer';
    padding?: number | string;
    outset?: boolean;
    ref?: Ref<HTMLDivElement>;
}
export function Surface({ level: own, as = 'div', radius = 'default', padding, outset = false, className, style, children, ref, ...rest }: SurfaceProps) {
    const parent = useSurface();
    const level = own ?? LAYER_AT[nextLevel(parent.level)];
    const Tag = as as 'div';
    const s: CSSProperties | undefined = padding !== undefined ? { padding, ...style } : style;
    const surface = SURFACE_OF[level];
    return (<Tag ref={ref} data-ds-component="Surface" data-ds-layer={level} className={cn(outset ? LEVEL[level].replace('ds-ring', 'ds-ring-outset') : LEVEL[level], radius === 'compact' && 'rounded-[var(--ds-radius-sm)]', className)} style={s} {...rest}>
      {surface === undefined ? children : <SurfaceProvider level={surface}>{children}</SurfaceProvider>}
    </Tag>);
}
export type IslandSize = 'sm' | 'md' | 'auto';
export type IslandSpace = 'none' | 'xs' | 'sm' | 'md';
export type IslandPad = IslandSpace | 'text' | 'label';
const ISLAND_HEIGHT: Record<IslandSize, string> = { md: 'h-12', sm: 'h-10', auto: 'h-auto' };
const ISLAND_PAD: Record<IslandPad, string> = { none: 'p-0', xs: 'p-1', sm: 'p-1.5', md: 'p-2', text: 'py-1.5 pl-4 pr-1.5', label: 'px-4 py-1.5' };
const ISLAND_GAP: Record<IslandSpace, string> = { none: 'gap-0', xs: 'gap-1', sm: 'gap-1.5', md: 'gap-2' };
const ISLAND_ALIGN = { start: 'items-start', center: 'items-center', end: 'items-end' } as const;
const ISLAND_JUSTIFY = { start: 'justify-start', center: 'justify-center', end: 'justify-end' } as const;
export interface IslandProps extends HTMLAttributes<HTMLDivElement> {
    as?: 'div' | 'span' | 'button';
    disabled?: boolean;
    size?: IslandSize;
    pad?: IslandPad;
    gap?: IslandSpace;
    align?: keyof typeof ISLAND_ALIGN;
    justify?: keyof typeof ISLAND_JUSTIFY;
    direction?: 'row' | 'col';
    outset?: boolean;
    children?: ReactNode;
    ref?: Ref<HTMLDivElement>;
}
export function Island({ as = 'div', size = 'md', pad, gap = 'xs', align = 'center', justify = 'start', direction = 'row', outset = false, className, children, ...rest }: IslandProps) {
    const inset = pad ?? (size === 'sm' ? 'xs' : 'sm');
    const Tag = as as 'div';
    return (<Tag {...(as === 'button' ? { type: 'button' } : null)} data-ds-component="Island" data-ds-layer="island" className={cn(outset ? LEVEL.island.replace('ds-ring', 'ds-ring-outset') : LEVEL.island, 'flex shrink-0', direction === 'col' && 'flex-col', ISLAND_ALIGN[align], justify !== 'start' && ISLAND_JUSTIFY[justify], ISLAND_GAP[gap], ISLAND_PAD[inset], ISLAND_HEIGHT[size], className)} {...rest}>
      <InIslandContext.Provider value>{children}</InIslandContext.Provider>
    </Tag>);
}
export function BlurBand({ className, children }: {
    className?: string;
    children: ReactNode;
}) {
    const band = useRef<HTMLDivElement>(null);
    usePublishChrome(band, 'top');
    return (<div ref={band} data-chrome-band="top" className={cn('header-backdrop-blur pointer-events-none absolute inset-x-0 top-0 z-10 rounded-t-[inherit] p-4', className)}>
      <div className="pointer-events-auto relative flex items-center gap-3">{children}</div>
    </div>);
}
export interface TitleDiscProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'color'> {
    icon: ReactNode;
    iconBg?: string;
    iconFg?: string;
    color?: string;
    size?: 'md' | 'sm';
}
export function TitleDisc({ icon, iconBg, iconFg, color, size = 'md', className, ...rest }: TitleDiscProps) {
    if (color !== undefined)
        deprecated('TitleDisc', 'color', 'iconBg');
    return (<span data-ds-component="TitleDisc" className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full text-generic-white transition-colors duration-200', size === 'sm' ? 'size-6 [&_svg]:size-3' : 'size-8 [&_svg]:size-4', iconBg ?? color ?? 'bg-primary-shades-base', iconFg, className)} {...rest}>
      {icon}
    </span>);
}
const textOf = (n: ReactNode): string => (typeof n === 'string' || typeof n === 'number' ? String(n) : '');
export interface TitleCrumb {
    id: string;
    label: ReactNode;
    icon?: ReactNode;
    tone?: 'default' | 'muted' | 'active';
    onClick?: () => void;
    disabled?: boolean;
    render?: (label: ReactNode) => ReactNode;
}
function CrumbLabel({ crumb }: {
    crumb: TitleCrumb;
}) {
    const tone = crumb.tone ?? 'default';
    const pressable = !!crumb.onClick && !crumb.disabled;
    const ai = useAiButton<HTMLButtonElement>({ ai: crumb.onClick ? { effect: 'view' } : false, children: crumb.label });
    const cls = cn('min-w-0 truncate leading-tight transition-colors duration-150', tone === 'muted' ? 'text-text-tertiary' : tone === 'active' ? 'font-semibold text-text-primary' : 'text-text-secondary', crumb.onClick && 'outline-none focus-visible:underline', pressable && 'cursor-pointer hover:text-text-primary');
    if (crumb.render)
        return <>{crumb.render(<span className={cls}>{crumb.label}</span>)}</>;
    return crumb.onClick ? (<button type="button" ref={ai.ref} {...ai.props} data-key={crumb.id} disabled={crumb.disabled} onClick={crumb.onClick} className={cls}>
      {crumb.label}
    </button>) : (<span data-key={crumb.id} className={cls}>
      {crumb.label}
    </span>);
}
function PathSteps({ path, direction, markFirst, compact = false }: {
    path: TitleCrumb[];
    direction: MotionDirection;
    markFirst: boolean;
    compact?: boolean;
}) {
    const reduced = useReducedMotion() ?? false;
    const v = reduced ? { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } } : slideVariants;
    return (<span className="flex min-w-0 items-center gap-1">
      <AnimatePresence initial={false} mode="popLayout" custom={direction}>
        {path.flatMap((c, i) => {
            const last = i === path.length - 1;
            const step = (<motion.span key={c.id} custom={direction} layout="position" variants={v} initial="enter" animate="center" exit="exit" transition={{ layout: SPRING.smooth, y: SPRING.smooth, opacity: { duration: 0.16 } }} data-surface-label={markFirst && i === 0 ? '' : undefined} className={cn('min-w-0 items-center gap-2 whitespace-nowrap', last ? 'flex' : 'hidden md-layout:flex')}>
              {c.icon && <span className={cn('flex shrink-0 text-text-tertiary', compact ? '[&_svg]:size-3.5' : '[&_svg]:size-4')}>{c.icon}</span>}
              <CrumbLabel crumb={c}/>
            </motion.span>);
            if (i === 0)
                return [step];
            return [
                <motion.span key={`sep-${c.id}`} custom={direction} layout="position" variants={v} initial="enter" animate="center" exit="exit" transition={{ layout: SPRING.smooth, y: SPRING.smooth, opacity: { duration: 0.16 } }} aria-hidden className="hidden shrink-0 px-1 text-text-tertiary md-layout:inline-flex">
              <svg viewBox="0 0 20 20" fill="none" className={compact ? 'size-3.5' : 'size-4'}>
                <path d="M8 5l5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </motion.span>,
                step,
            ];
        })}
      </AnimatePresence>
    </span>);
}
export interface TitleIslandProps {
    icon?: ReactNode;
    iconBg?: string;
    iconFg?: string;
    color?: string;
    path?: TitleCrumb[];
    title?: ReactNode;
    variant?: 'island' | 'card';
    subtitle?: ReactNode;
    className?: string;
    direction?: MotionDirection;
    titleKey?: string;
    markAppName?: boolean;
    fluid?: boolean;
    count?: number;
    iconOnly?: boolean;
}
function TitleCount({ count }: {
    count: number;
}) {
    return (<Badge variant="accent" tone="neutral" size="sm" className="shrink-0 tabular-nums">
      {count.toLocaleString()}
    </Badge>);
}
export function TitleIsland({ icon, iconBg, iconFg, color, path, title, subtitle, className, direction = 'forward', titleKey, markAppName = false, fluid = false, count, variant = 'island', iconOnly: iconOnlyProp = false }: TitleIslandProps) {
    const iconOnly = iconOnlyProp && !!icon;
    if (color !== undefined)
        deprecated('TitleIsland', 'color', 'iconBg');
    const key = titleKey ?? `${textOf(title)}|${textOf(subtitle)}`;
    const card = variant === 'card';
    const titleText = cn('truncate font-semibold leading-tight text-text-primary', card && 'ds-text-p-sm');
    const contents = (<>
      {icon && (<TitleDisc iconBg={iconBg ?? color} iconFg={iconFg} size={card ? 'sm' : 'md'} data-surface-disc={markAppName ? '' : undefined} icon={path ? (icon) : (<SlideSwap id={key} direction={direction} className="items-center justify-center">
                {icon}
              </SlideSwap>)}/>)}
      {iconOnly ? (<span className="sr-only">{title}</span>) : fluid ? (<span className="flex min-w-0 flex-1">
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-1.5">
              <span data-surface-label={markAppName ? '' : undefined} className={titleText}>
                {title}
              </span>
              {count !== undefined && <TitleCount count={count}/>}
            </span>
            {subtitle && <span className="ds-text-p-xs truncate text-text-tertiary">{subtitle}</span>}
          </span>
        </span>) : (<AutoWidth className="min-w-0 max-w-full">
        <span className="inline-flex min-w-0">
        {path ? (<PathSteps path={path} direction={direction} markFirst={markAppName} compact={card}/>) : (<SlideSwap id={key} direction={direction}>
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-1.5">
              <span data-surface-label={markAppName ? '' : undefined} className={titleText}>
                {title}
              </span>
              {count !== undefined && <TitleCount count={count}/>}
            </span>
            {subtitle && <span className="ds-text-p-xs truncate text-text-tertiary">{subtitle}</span>}
          </span>
        </SlideSwap>)}
        </span>
      </AutoWidth>)}
    </>);
    return variant === 'card' ? (<div data-ds-component="TitleIsland" data-variant="card" data-icon-only={iconOnly || undefined} className={cn('flex min-h-8 min-w-0 items-center gap-2 rounded-full border border-[color:var(--sys-border-control)] bg-[var(--sys-surface)] [box-shadow:var(--sys-shadow-card)] ds-text-p-sm', iconOnly ? 'shrink-0 p-[3px]' : 'py-px ps-[3px] pe-3', className)}>
      {contents}
    </div>) : <Island data-ds-component="TitleIsland" gap="md" className={className}>{contents}</Island>;
}
function holdsContent(node: HTMLElement): boolean {
    return !!node.textContent?.trim() || !!node.querySelector('button, a[href], input, select, textarea, img, svg, [role="button"]');
}
export function FooterBand({ className, children, onHeight, surface = 'ground', variant = 'actions' }: {
    className?: string;
    children: ReactNode;
    onHeight?: (height: number) => void;
    surface?: 'ground' | 'none';
    variant?: 'actions' | 'composer';
}) {
    const band = useRef<HTMLDivElement>(null);
    const island = useRef<HTMLDivElement>(null);
    const [filled, setFilled] = useState(true);
    usePublishChrome(band, 'bottom');
    useLayoutEffect(() => {
        const node = island.current;
        const outer = band.current;
        if (!node || !outer)
            return;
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
    return (<div ref={band} data-footer-band="" data-variant={variant} className={cn('pointer-events-none absolute inset-x-0 bottom-0 z-10 rounded-b-[inherit] p-3', composer ? 'footer-backdrop-blur' : surface === 'ground' && 'bg-bg-solid-base', !filled && 'hidden', className)}>
      <div ref={island} className={cn('pointer-events-auto relative flex justify-center', composer && 'min-w-0')}>
        {composer ? children : <Island size="auto" gap="sm">{children}</Island>}
      </div>
    </div>);
}
export function useFooterClearance() {
    const [clearance, setClearance] = useState(0);
    return { clearance, onHeight: setClearance };
}
export function Section({ title, description, action, className, children }: {
    title?: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    className?: string;
    children: ReactNode;
}) {
    return (<Surface level="card" as="section" data-ds-component="Section" className={cn('flex flex-col gap-4 p-5', className)}>
      {(title || action) && (<div className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {title && <h3 className="ds-text-p-md font-semibold text-text-primary">{title}</h3>}
            {description && <p className="ds-text-p-sm text-text-secondary">{description}</p>}
          </div>
          {action}
        </div>)}
      {children}
    </Surface>);
}
export function Pill({ quiet, className, children, ...rest }: {
    quiet?: boolean;
    children: ReactNode;
} & HTMLAttributes<HTMLDivElement>) {
    return (<div data-ds-layer={quiet ? 'pillQuiet' : 'pill'} className={cn(quiet ? LEVEL.pillQuiet : LEVEL.pill, 'ds-text-p-sm flex h-12 items-center gap-2 px-4', className)} {...rest}>
      {children}
    </div>);
}
