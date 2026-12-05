'use client';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls, useIsPresent, useReducedMotion, type HTMLMotionProps, type PanInfo } from 'framer-motion';
import { AiBlockingLayer } from '@/lib/ai';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Loadable } from '../Feedback/Skeletons';
import { Input } from '../Input/Input';
import { FooterBand, Island, TitleDisc, TitleIsland, useFooterClearance } from '../Layer/Layer';
import { deprecated } from '../vocabulary';
import { CloseGlyph } from '../Overlay/Overlay';
import { useExpand } from '../Expand/Expand';
import { AutoHeight, DIM, MOTION, motionPreset } from '../motion';
import { LayerScope, useLayer } from '../Layers/LayerStack';
import { AppLayoutContext, useAppLayout, type ScreenLayout } from '../responsive';
export type PanelForm = 'dialog' | 'sheet' | 'anchored' | 'column';
export type PanelPhoneForm = 'bottom-sheet' | 'dialog';
export type PanelSize = 'sm' | 'md' | 'lg' | 'xl';
const WIDTH: Record<PanelSize, number> = { sm: 420, md: 560, lg: 760, xl: 960 };
const SHEET_WIDTH: Record<PanelSize, number> = { sm: 380, md: 460, lg: 560, xl: 680 };
const GAP = 8;
const EDGE = 12;
const PANEL_FRAME = 'rounded-[var(--ds-radius-max)] ds-ring bg-[var(--sys-shell-tint)] p-2 shadow-depth-4 outline-none';
const PANEL_BODY = 'relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--ds-radius-7xl)] [--app-body-radius:var(--ds-radius-7xl)] bg-bg-solid-base text-text-primary';
type Placement = {
    kind: 'center';
} | {
    kind: 'right';
    width: number;
} | {
    kind: 'bottom';
} | {
    kind: 'column';
} | {
    kind: 'anchored';
    anchor: () => HTMLElement | null;
    width: number;
    align: 'start' | 'end';
};
interface LayerProps {
    open: boolean;
    onClose: () => void;
    closable: boolean;
    closeOnScrim: boolean;
    placement: Placement;
    container?: HTMLElement | null;
    role: 'dialog' | 'alertdialog';
    labelledBy: string;
    describedBy?: string;
    aiLabel?: string;
    dim?: boolean;
    frameClassName: string;
    frameStyle?: CSSProperties;
    dataComponent: string;
    contentTheme?: 'inherit' | 'dark';
    origin?: () => HTMLElement | null;
    returnTo?: () => HTMLElement | null;
    onExitComplete?: () => void;
    children: (parts: {
        dragHandle: (event: React.PointerEvent) => void;
    }) => ReactNode;
}
function anchoredBox(anchor: HTMLElement | null, container: HTMLElement | null | undefined, width: number, align: 'start' | 'end'): CSSProperties | null {
    if (!anchor)
        return null;
    const a = anchor.getBoundingClientRect();
    const b = container ? container.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight };
    const w = Math.min(width, b.width - EDGE * 2);
    const below = b.bottom - a.bottom - GAP - EDGE;
    const above = a.top - b.top - GAP - EDGE;
    const down = below >= 320 || below >= above;
    const x = align === 'end' ? a.right - b.left - w : a.left - b.left;
    const left = Math.max(EDGE, Math.min(x, b.width - EDGE - w));
    return down
        ? { left, top: a.bottom - b.top + GAP, width: w, maxHeight: Math.max(160, below) }
        : { left, bottom: b.bottom - a.top + GAP, width: w, maxHeight: Math.max(160, above) };
}
function FrameBox({ origin, frameRef, ...rest }: HTMLMotionProps<'div'> & {
    origin?: () => HTMLElement | null;
    frameRef: RefObject<HTMLDivElement | null>;
}) {
    return origin ? <ExpandingFrame origin={origin} frameRef={frameRef} {...rest}/> : <motion.div ref={frameRef} {...rest}/>;
}
function ExpandingFrame({ origin, frameRef, ...rest }: HTMLMotionProps<'div'> & {
    origin: () => HTMLElement | null;
    frameRef: RefObject<HTMLDivElement | null>;
}) {
    const own = useRef<HTMLDivElement>(null);
    useExpand(own, { origin, contentSelector: '[data-expand-content]' });
    return (<motion.div ref={node => {
            own.current = node;
            frameRef.current = node;
        }} {...rest}/>);
}
function Layer({ open, onClose, closable, closeOnScrim, placement, container, role, labelledBy, describedBy, aiLabel, dim = true, frameClassName, frameStyle, dataComponent, contentTheme, origin, returnTo, onExitComplete, children }: LayerProps) {
    const ref = useRef<HTMLDivElement>(null);
    const reduce = useReducedMotion() ?? false;
    const drag = useDragControls();
    const [box, setBox] = useState<CSSProperties | null>(null);
    const [mounted, setMounted] = useState(false);
    useLayoutEffect(() => setMounted(true), []);
    const present = useIsPresent();
    const shown = open && present;
    const [retained, setRetained] = useState(false);
    useLayoutEffect(() => { if (shown)
        setRetained(true); }, [shown]);
    const exitComplete = () => {
        if (shown)
            return;
        setRetained(false);
        onExitComplete?.();
    };
    const layer = useLayer({
        open: shown,
        kind: placement.kind === 'center' ? 'dialog' : placement.kind === 'anchored' ? 'popover' : 'sheet',
        refs: [ref],
        onDismiss: () => onClose(),
        dismissOnEscape: closable,
        dismissOnOutside: closable && closeOnScrim && !container,
        trapFocus: true,
        lockScroll: !container,
        initialFocus: 'first',
        returnFocus: returnTo ? () => returnTo() : true,
    });
    useLayoutEffect(() => {
        if (open && placement.kind === 'anchored')
            setBox(anchoredBox(placement.anchor(), container, placement.width, placement.align));
    }, [open]);
    if (!mounted || (!shown && !retained))
        return null;
    const pos = container ? 'absolute' : 'fixed';
    const bottom = placement.kind === 'bottom';
    const presetMotion = () => placement.kind === 'bottom'
        ? motionPreset('sheet', { side: 'bottom', reduced: reduce })
        : placement.kind === 'right'
            ? motionPreset('sheet', { side: 'right', reduced: reduce })
            : placement.kind === 'anchored'
                ? motionPreset('pop', { side: 'bottom', reduced: reduce })
                : motionPreset('dialog', { reduced: reduce });
    const frameMotion = origin ? {} : (({ style: _s, ...m }) => m)(presetMotion());
    const onDragEnd = (_: unknown, info: PanInfo) => {
        if (closable && (info.offset.y > 120 || info.velocity.y > 600))
            onClose();
    };
    const placeClass = placement.kind === 'column' ? 'inset-0'
        : placement.kind === 'center'
            ? 'inset-0 m-auto h-fit max-h-[calc(100%-32px)] w-[calc(100%-32px)]'
            : placement.kind === 'right'
                ? 'bottom-2 right-2 top-2 w-[calc(100%-16px)]'
                : placement.kind === 'bottom'
                    ? 'inset-x-2 bottom-2 max-h-[calc(100%-56px)] pb-[env(safe-area-inset-bottom,0px)]'
                    : '';
    const placeStyle: CSSProperties = placement.kind === 'right' ? { maxWidth: placement.width } : placement.kind === 'anchored' ? { ...(box ?? { visibility: 'hidden' }) } : {};
    const content = (<AnimatePresence propagate onExitComplete={exitComplete}>
      {shown && (<AiBlockingLayer key="layer" aiLabel={aiLabel}>
          <motion.div aria-hidden data-panel-scrim="" className={cn(pos, 'inset-0 rounded-[inherit]', dim ? DIM.dialog : 'bg-transparent')} style={{ zIndex: layer.zIndex }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={MOTION.scrim} onClick={() => container && closeOnScrim && closable && onClose()}/>
          <FrameBox origin={origin} frameRef={ref} role={role} aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy} data-ds-component={dataComponent} data-ds-panel-content-theme={contentTheme === 'dark' ? 'dark' : undefined} {...layer.layerProps} tabIndex={-1} className={cn(pos, 'pointer-events-auto flex flex-col', placeClass, frameClassName)} style={{ ...placeStyle, ...frameStyle, zIndex: layer.zIndex + 1 }} {...frameMotion} drag={bottom && !reduce ? 'y' : false} dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }} onDragEnd={onDragEnd}>
            <LayerScope layer={layer}>{children({ dragHandle: event => bottom && drag.start(event) })}</LayerScope>
          </FrameBox>
        </AiBlockingLayer>)}
    </AnimatePresence>);
    return createPortal(<div data-nested-modal="true">{content}</div>, container ?? document.body);
}
export interface PanelProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    subtitle?: ReactNode;
    count?: number;
    icon?: ReactNode;
    iconBg?: string;
    iconColor?: string;
    form?: PanelForm;
    phoneForm?: PanelPhoneForm;
    tabletForm?: PanelPhoneForm;
    anchor?: () => HTMLElement | null;
    align?: 'start' | 'end';
    size?: PanelSize;
    headerActions?: ReactNode;
    footer?: ReactNode;
    footerPlacement?: 'floating' | 'inline';
    closable?: boolean;
    closeOnScrim?: boolean;
    loading?: boolean;
    skeleton?: ReactNode;
    container?: HTMLElement | null;
    layout?: 'auto' | ScreenLayout;
    contentTheme?: 'inherit' | 'dark';
    bodyPadding?: number;
    origin?: () => HTMLElement | null;
    onExitComplete?: () => void;
    children: ReactNode;
}
export function Panel({ open, onClose, title, subtitle, count, icon, iconBg: ownIconBg, iconColor, form = 'dialog', phoneForm = 'bottom-sheet', tabletForm, anchor, align = 'end', size = 'md', headerActions, footer, footerPlacement = 'floating', closable = true, closeOnScrim = true, loading, skeleton, container, layout: layoutProp = 'auto', contentTheme = 'inherit', bodyPadding = 12, origin, onExitComplete, children, }: PanelProps) {
    if (iconColor !== undefined)
        deprecated('Panel', 'iconColor', 'iconBg');
    const iconBg = ownIconBg ?? iconColor;
    const screen = useAppLayout();
    const layout = layoutProp === 'auto' ? screen : layoutProp;
    const phone = layout === 'phone';
    const titleId = useId();
    const compactForm = phone ? phoneForm : layout === 'tablet' ? tabletForm : undefined;
    const resolved: PanelForm | 'bottom-sheet' = compactForm ?? ((form === 'anchored' && !anchor) || (form === 'column' && !container) ? 'dialog' : form);
    const placement: Placement = resolved === 'column' ? { kind: 'column' }
        : resolved === 'bottom-sheet'
            ? { kind: 'bottom' }
            : resolved === 'sheet'
                ? { kind: 'right', width: SHEET_WIDTH[size] }
                : resolved === 'anchored'
                    ? { kind: 'anchored', anchor: anchor!, width: Math.min(WIDTH[size], 480), align }
                    : { kind: 'center' };
    return (<Layer open={open} onClose={onClose} closable={closable} closeOnScrim={closeOnScrim} placement={placement} container={container} role="dialog" labelledBy={titleId} aiLabel={typeof title === 'string' ? title : undefined} dim={resolved !== 'anchored' && resolved !== 'column'} onExitComplete={onExitComplete} dataComponent="Panel" contentTheme={contentTheme} origin={origin} returnTo={anchor} frameClassName={cn(PANEL_FRAME, 'gap-1', resolved === 'dialog' && !phone && 'max-h-[min(820px,calc(100%-96px))]')} frameStyle={resolved === 'dialog' ? { maxWidth: WIDTH[size] } : undefined}>
      {({ dragHandle }) => (<AppLayoutContext.Provider value={layout}>
          {resolved === 'bottom-sheet' && (<div onPointerDown={dragHandle} className="flex shrink-0 cursor-grab touch-none justify-center pb-0.5 pt-1 active:cursor-grabbing">
              <span aria-hidden className="h-1 w-10 rounded-full bg-text-quaternary/60"/>
            </div>)}
          <div onPointerDown={dragHandle} className={cn('flex shrink-0 items-center gap-2 p-1', resolved === 'bottom-sheet' && 'touch-none')}>
            <span id={titleId} className="contents">
              <TitleIsland icon={icon} iconBg={iconBg} title={title} subtitle={subtitle} count={count} fluid className="min-w-0 max-w-full shrink"/>
            </span>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {headerActions && <Island size="auto">{headerActions}</Island>}
              {closable && (<Island size="auto">
                  <Button intent="white" shape="pill" size="sm" icon={CloseGlyph} iconSize={14} aria-label="Close" ai={{ label: 'Close', effect: 'view' }} onClick={onClose}/>
                </Island>)}
            </div>
          </div>
          <PanelBody footer={footer} footerPlacement={footerPlacement} padding={bodyPadding} loading={loading} skeleton={skeleton}>
            {children}
          </PanelBody>
        </AppLayoutContext.Provider>)}
    </Layer>);
}
function PanelBody({ footer, footerPlacement, padding, loading, skeleton, children }: {
    footer?: ReactNode;
    footerPlacement: 'floating' | 'inline';
    padding: number;
    loading?: boolean;
    skeleton?: ReactNode;
    children: ReactNode;
}) {
    const foot = useFooterClearance();
    const clearance = footer && footerPlacement === 'floating' ? foot.clearance : 0;
    return (<div className={cn(PANEL_BODY, 'ds-overlay-body')}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ padding, paddingBottom: padding + clearance }}>
        
        <AutoHeight>
          <Loadable loading={!!loading} skeleton={skeleton}>
            <div data-expand-content="" className="flex flex-col gap-3">{children}</div>
          </Loadable>
        </AutoHeight>
      </div>
      {footer && (footerPlacement === 'inline' ? <div data-panel-footer="" className="shrink-0 p-3">{footer}</div> : <FooterBand onHeight={foot.onHeight} surface="none">{footer}</FooterBand>)}
    </div>);
}
export interface ConfirmProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    description?: ReactNode;
    confirmLabel: string;
    onConfirm: () => void;
    cancelLabel?: string;
    tone?: 'danger' | 'default';
    icon?: ReactNode;
    confirmPhrase?: string;
    busy?: boolean;
    error?: ReactNode;
    anchor?: () => HTMLElement | null;
    origin?: () => HTMLElement | null;
    container?: HTMLElement | null;
    layout?: 'auto' | ScreenLayout;
}
export function Confirm({ open, onClose, title, description, confirmLabel, onConfirm, cancelLabel = 'Cancel', tone = 'danger', icon, confirmPhrase, busy = false, error, anchor, origin, container, layout: layoutProp = 'auto', }: ConfirmProps) {
    const screen = useAppLayout();
    const layout = layoutProp === 'auto' ? screen : layoutProp;
    const anchored = !!anchor && layout !== 'phone';
    const titleId = useId();
    const descId = useId();
    const [typed, setTyped] = useState('');
    useLayoutEffect(() => {
        if (open)
            setTyped('');
    }, [open]);
    const locked = !!confirmPhrase && typed.trim().toLowerCase() !== confirmPhrase.trim().toLowerCase();
    return (<Layer open={open} onClose={onClose} closable={!busy} closeOnScrim placement={anchored ? { kind: 'anchored', anchor: anchor!, width: 360, align: 'end' } : { kind: 'center' }} container={container} role="alertdialog" labelledBy={titleId} describedBy={description ? descId : undefined} aiLabel={typeof title === 'string' ? title : undefined} dim={!anchored} dataComponent="Confirm" origin={origin} returnTo={anchor} frameClassName={PANEL_FRAME} frameStyle={anchored ? undefined : { maxWidth: 420 }}>
      {() => (<div className={cn(PANEL_BODY, 'gap-3 p-3')}>
          <div className="flex flex-col gap-3 p-4">
            {icon && (<TitleDisc icon={icon} className="size-10" iconBg={tone === 'danger' ? 'bg-red-fill-quaternary' : 'bg-primary-fill-quaternary'} iconFg={tone === 'danger' ? 'text-red-shades-base' : 'text-primary-shades-base'}/>)}
            <h2 id={titleId} className="ds-text-p-lg font-semibold text-text-primary">
              {title}
            </h2>
            {description && (<p id={descId} className="ds-text-p-sm text-text-secondary">
                {description}
              </p>)}
            {confirmPhrase && (<Input label={`Type “${confirmPhrase}” to confirm`} value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" spellCheck={false} disabled={busy} ai={false}/>)}
          </div>
          {error && (<p role="alert" className="ds-text-p-sm px-2 text-[var(--ds-text-error-tertiary)]">
              {error}
            </p>)}
          <div className="flex justify-end gap-2 px-1 pb-1">
            <Button intent="white" shape="pill" onClick={onClose} disabled={busy} ai={{ label: cancelLabel, effect: 'view' }}>
              {cancelLabel}
            </Button>
            <Button intent={tone === 'danger' ? 'destructive' : 'filledPrimary'} shape="pill" onClick={onConfirm} loading={busy} disabled={locked} ai={{ label: confirmLabel, invoke: false }}>
              {confirmLabel}
            </Button>
          </div>
        </div>)}
    </Layer>);
}
