'use client';
import '../tokens/tokens.css';
import '../tokens/semantic.css';
import { useId, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'framer-motion';
import type { HTMLMotionProps } from 'framer-motion';
import { AiBlockingLayer } from '@/lib/ai';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { FloatingPortal } from '../floating';
import { DIM, EASE_OUT, MOTION } from '../motion';
import { LayerScope, useLayer, type LayerHandle } from '../Layers/LayerStack';
import { chromeTop } from '../Layers/chrome';
import { Z } from '../Layers/z';
import { BlurBand, FooterBand, Island, TitleDisc, TitleIsland, useFooterClearance } from '../Layer/Layer';
import { Loadable } from '../Feedback/Skeletons';
export const OVERLAY_EASE = EASE_OUT;
function useShellLayer(open: boolean, onDismiss: () => void, ref: RefObject<HTMLDivElement | null>, { escape = true, outside = true }: {
    escape?: boolean;
    outside?: boolean;
} = {}): LayerHandle & {
    shown: boolean;
} {
    const present = useIsPresent();
    const shown = open && present;
    const layer = useLayer({
        open: shown,
        kind: 'dialog',
        refs: [ref],
        onDismiss: () => onDismiss(),
        dismissOnEscape: escape,
        dismissOnOutside: outside,
        trapFocus: true,
        lockScroll: true,
        initialFocus: 'first',
    });
    return { ...layer, shown };
}
const FRAME = 'rounded-[32px] ds-ring bg-bg-opacity-base-quaternary p-2 shadow-depth-4 outline-none backdrop-blur-[24px]';
const BODY = 'relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[26px] ds-ring bg-bg-solid-base';
export const OVERLAY_FRAME = FRAME;
export const OVERLAY_BODY = BODY;
export const CloseGlyph = (<svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3.5">
    <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
  </svg>);
export function CloseIsland({ onClose, label = 'Close', disabled }: {
    onClose: () => void;
    label?: string;
    disabled?: boolean;
}) {
    return (<Island size="auto">
      <Button intent="white" shape="pill" size="sm" icon={CloseGlyph} iconSize={14} aria-label={label} ai={{ label, effect: 'view' }} disabled={disabled} onClick={onClose}/>
    </Island>);
}
interface FrameProps {
    title: ReactNode;
    subtitle?: ReactNode;
    icon?: ReactNode;
    iconColor?: string;
    headerActions?: ReactNode;
    footer?: ReactNode;
    onClose?: () => void;
    titleId: string;
    bodyPadding: number;
    bodyClassName?: string;
    loading?: boolean;
    skeleton?: ReactNode;
    children: ReactNode;
}
function ShellInside({ title, subtitle, icon, iconColor, headerActions, footer, onClose, titleId, bodyPadding, bodyClassName, loading = false, skeleton, children }: FrameProps) {
    const foot = useFooterClearance();
    return (<>
      <div className="flex items-center gap-2 p-1">
        <span id={titleId} className="contents">
          <TitleIsland icon={icon} iconBg={iconColor} title={title} subtitle={subtitle} className="min-w-0 max-w-full"/>
        </span>
        <div className="ml-auto flex items-center gap-2">
          {headerActions && <Island size="auto">{headerActions}</Island>}
          {onClose && <CloseIsland onClose={onClose}/>}
        </div>
      </div>
      <div className={BODY}>
        <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', bodyClassName)} style={{ padding: bodyPadding, paddingBottom: (bodyPadding ?? 0) + foot.clearance }}>
          <Loadable loading={loading} skeleton={skeleton}>
            <div className="flex flex-col gap-3">{children}</div>
          </Loadable>
        </div>
        {footer && <FooterBand onHeight={foot.onHeight}>{footer}</FooterBand>}
      </div>
    </>);
}
function Scrim({ dim = DIM.soft, zIndex }: {
    dim?: string;
    zIndex: number;
}) {
    return <motion.div aria-hidden className={cn('fixed inset-0', dim)} style={{ zIndex }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={MOTION.scrim}/>;
}
const MODAL_WIDTH = { sm: 420, md: 560, lg: 760, xl: 960 };
export interface ModalProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    subtitle?: ReactNode;
    icon?: ReactNode;
    iconColor?: string;
    size?: keyof typeof MODAL_WIDTH;
    headerActions?: ReactNode;
    footer?: ReactNode;
    closable?: boolean;
    closeOnScrim?: boolean;
    bodyPadding?: number;
    bodyClassName?: string;
    loading?: boolean;
    skeleton?: ReactNode;
    maxWidth?: number | string;
    maxHeight?: string;
    children: ReactNode;
}
export function Modal({ open, onClose, title, subtitle, icon, iconColor, size = 'sm', headerActions, footer, closable = true, closeOnScrim = true, bodyPadding = 12, bodyClassName, maxWidth, maxHeight, loading, skeleton, children }: ModalProps) {
    const ref = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const reduce = useReducedMotion();
    const layer = useShellLayer(open, onClose, ref, { escape: closable, outside: closable && closeOnScrim });
    return (<FloatingPortal>
      <AnimatePresence propagate>
        {layer.shown && (<AiBlockingLayer key="layer" aiLabel={typeof title === 'string' ? title : undefined}>
            <Scrim zIndex={layer.zIndex}/>
            <div className="pointer-events-none fixed inset-0 flex items-end justify-center p-2 sm-layout:items-center sm-layout:p-6" style={{ zIndex: layer.zIndex + 1 }}>
              <motion.div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} data-ds-component="Modal" {...layer.layerProps} tabIndex={-1} className={cn('pointer-events-auto relative flex max-h-[min(820px,calc(100dvh-16px))] w-full flex-col gap-1 sm-layout:max-h-[min(820px,calc(100dvh-96px))]', FRAME)} style={{ maxWidth: maxWidth ?? MODAL_WIDTH[size], ...(maxHeight ? { maxHeight } : {}) }} initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }} transition={MOTION.modal}>
                <LayerScope layer={layer}>
                <ShellInside title={title} subtitle={subtitle} icon={icon} iconColor={iconColor} headerActions={headerActions} footer={footer} onClose={closable ? onClose : undefined} titleId={titleId} bodyPadding={bodyPadding} bodyClassName={bodyClassName} loading={loading} skeleton={skeleton}>
                  {children}
                </ShellInside>
                </LayerScope>
              </motion.div>
            </div>
          </AiBlockingLayer>)}
      </AnimatePresence>
    </FloatingPortal>);
}
export interface DialogProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    description?: ReactNode;
    icon?: ReactNode;
    tone?: 'default' | 'danger';
    confirmLabel: string;
    onConfirm: () => void;
    cancelLabel?: string;
    loading?: boolean;
    children?: ReactNode;
}
export function Dialog({ open, onClose, title, description, icon, tone = 'default', confirmLabel, onConfirm, cancelLabel = 'Cancel', loading, children }: DialogProps) {
    const ref = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const descId = useId();
    const reduce = useReducedMotion();
    const layer = useShellLayer(open, onClose, ref, { escape: !loading, outside: !loading });
    return (<FloatingPortal>
      <AnimatePresence propagate>
        {layer.shown && (<AiBlockingLayer key="layer" aiLabel={typeof title === 'string' ? title : undefined}>
            <Scrim dim={DIM.confirm} zIndex={layer.zIndex}/>
            <div className="pointer-events-none fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: layer.zIndex + 1 }}>
              <motion.div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descId : undefined} data-ds-component="Dialog" {...layer.layerProps} tabIndex={-1} className={cn('pointer-events-auto relative w-full max-w-[420px]', FRAME)} initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }} transition={MOTION.confirm}>
                <LayerScope layer={layer}>
                <div className={cn(BODY, 'gap-3 p-3')}>
                  <div className="relative flex flex-col gap-3 rounded-4xl ds-ring bg-bg-solid-primary p-5 [box-shadow:var(--sys-shadow-raised)]">
                    {icon && (<TitleDisc icon={icon} className="size-10" iconBg={tone === 'danger' ? 'bg-red-fill-quaternary' : 'bg-primary-fill-quaternary'} iconFg={tone === 'danger' ? 'text-red-shades-base' : 'text-primary-shades-base'}/>)}
                    <h2 id={titleId} className="lg-typography text-text-primary">
                      {title}
                    </h2>
                    {description && (<p id={descId} className="md-typography text-text-secondary">
                        {description}
                      </p>)}
                    {children}
                  </div>
                  <div className="flex justify-end gap-2 px-1 pb-1">
                    <Button intent="white" shape="pill" onClick={onClose} disabled={loading} ai={{ label: cancelLabel, effect: 'view' }}>
                      {cancelLabel}
                    </Button>
                    <Button intent={tone === 'danger' ? 'destructive' : 'filledPrimary'} shape="pill" onClick={onConfirm} loading={loading} ai={{ label: confirmLabel, invoke: false }}>
                      {confirmLabel}
                    </Button>
                  </div>
                </div>
                </LayerScope>
              </motion.div>
            </div>
          </AiBlockingLayer>)}
      </AnimatePresence>
    </FloatingPortal>);
}
export interface SheetProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    description?: ReactNode;
    icon?: ReactNode;
    iconColor?: string;
    actions?: ReactNode;
    footer?: ReactNode;
    side?: 'right' | 'bottom';
    width?: number;
    loading?: boolean;
    skeleton?: ReactNode;
    children: ReactNode;
}
export function Sheet({ open, onClose, title, description, icon, iconColor, actions, footer, side = 'right', width = 460, loading, skeleton, children }: SheetProps) {
    const ref = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const reduce = useReducedMotion();
    const layer = useShellLayer(open, onClose, ref);
    const fromRight = side === 'right';
    return (<FloatingPortal>
      <AnimatePresence propagate>
        {layer.shown && (<AiBlockingLayer key="layer" aiLabel={typeof title === 'string' ? title : undefined}>
            <Scrim zIndex={layer.zIndex}/>
            <motion.div ref={ref as RefObject<HTMLDivElement>} role="dialog" aria-modal="true" aria-labelledby={titleId} data-ds-component="Sheet" {...layer.layerProps} tabIndex={-1} className={cn('fixed flex flex-col gap-1', FRAME, fromRight ? 'bottom-2 right-2 top-2' : 'inset-x-2 bottom-2 max-h-[85vh]')} style={{ zIndex: layer.zIndex + 1, ...(fromRight ? { width: `min(${width}px, calc(100vw - 16px))` } : {}) }} {...((reduce
            ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
            : fromRight
                ? { initial: { x: '105%' }, animate: { x: 0 }, exit: { x: '105%' } }
                : { initial: { y: '105%' }, animate: { y: 0 }, exit: { y: '105%' } }) as HTMLMotionProps<'div'>)} transition={MOTION.sheet}>
              <LayerScope layer={layer}>
                <ShellInside title={title} subtitle={description} icon={icon} iconColor={iconColor} headerActions={actions} footer={footer} onClose={onClose} titleId={titleId} bodyPadding={12} loading={loading} skeleton={skeleton}>
                  {children}
                </ShellInside>
              </LayerScope>
            </motion.div>
          </AiBlockingLayer>)}
      </AnimatePresence>
    </FloatingPortal>);
}
export interface StackPanel {
    key: string;
    title: ReactNode;
    onClose: () => void;
    actions?: ReactNode;
    center?: ReactNode;
    closePlacement?: 'left' | 'right';
    footer?: ReactNode;
    loading?: boolean;
    skeleton?: ReactNode;
    content: ReactNode;
}
export type PanelHeight = 'hug' | 'fill' | number;
export interface CardStackProps {
    panel: StackPanel | null;
    children: ReactNode;
    height?: PanelHeight;
    scroll?: boolean;
    maxHeight?: number;
    dim?: boolean;
    className?: string;
}
export function CardStack({ panel, children, height = 'hug', scroll = false, maxHeight = 560, dim = false, className }: CardStackProps) {
    const reduce = useReducedMotion();
    const foot = useFooterClearance();
    const open = !!panel;
    const right = panel?.closePlacement === 'right';
    const fixed = height !== 'hug';
    const scrolls = scroll ? 'overflow-y-auto overscroll-contain' : fixed ? 'overflow-hidden' : '';
    return (<div data-ds-component="CardStack" data-height={typeof height === 'number' ? 'px' : height} className={cn('relative grid w-full', fixed && 'grid-rows-[minmax(0,1fr)]', height === 'fill' && 'h-full', className)} style={typeof height === 'number' ? { height } : undefined}>
      <motion.div className={cn('relative min-h-0 w-full overflow-hidden rounded-[32px] ds-ring bg-bg-solid-base [grid-area:1/1]', fixed && 'h-full')} style={{ transformOrigin: 'top center' }} animate={open && !reduce ? { scale: 0.93 } : { scale: 1 }} transition={MOTION.recedeStack} inert={open || undefined}>
        <div className={cn(fixed && 'h-full', fixed && (scroll ? 'overflow-y-auto' : 'overflow-hidden'))}>{children}</div>
        <AnimatePresence>
          {open && dim && <motion.div className={cn('absolute inset-0', DIM.soft)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={MOTION.scrimSlow}/>}
        </AnimatePresence>
      </motion.div>
      <AnimatePresence>
        {panel && (<motion.div key={panel.key} role="region" aria-label={typeof panel.title === 'string' ? panel.title : undefined} className={cn('mb-1 mt-10 flex min-h-0 [grid-area:1/1]', fixed ? 'self-stretch' : 'self-start')} style={{ zIndex: Z.raised }} initial={reduce ? { opacity: 0 } : { y: '100vh' }} animate={reduce ? { opacity: 1 } : { y: 0 }} exit={reduce ? { opacity: 0 } : { y: '100vh' }} transition={MOTION.layerIn.stack}>
            
            <div className="relative flex min-h-0 w-full flex-col overflow-hidden rounded-[32px] ds-ring bg-bg-solid-base ds-shadow-layer-flush">
              <div data-scroll-root="" className={cn('flex min-h-0 w-full flex-1 flex-col gap-3 px-3', scrolls)} style={{ paddingTop: chromeTop(8), paddingBottom: 12 + foot.clearance, maxHeight: !fixed && scroll ? maxHeight : undefined }}>
                <Loadable loading={!!panel.loading} skeleton={panel.skeleton}>
                  <div className="flex flex-col gap-3">{panel.content}</div>
                </Loadable>
              </div>
              <BlurBand>
                {!right && <CloseIsland onClose={panel.onClose}/>}
                <Island pad="label" className="min-w-0">
                  <span className="md-typography truncate font-semibold text-text-primary">{panel.title}</span>
                </Island>
                {(panel.actions || right) && (<div className="ml-auto flex items-center gap-2">
                    {panel.actions && <Island size="auto">{panel.actions}</Island>}
                    {right && <CloseIsland onClose={panel.onClose}/>}
                  </div>)}
                {panel.center && <div className="absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 sm-layout:block">{panel.center}</div>}
              </BlurBand>
              {panel.footer && <FooterBand onHeight={foot.onHeight}>{panel.footer}</FooterBand>}
            </div>
          </motion.div>)}
      </AnimatePresence>
    </div>);
}
