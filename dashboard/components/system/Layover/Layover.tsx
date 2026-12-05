'use client';
import { useEffect, useRef } from 'react';
import type { ReactNode, Ref } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AiBlockingLayer } from '@/lib/ai';
import { cn } from '@/lib/utils/tailwindMerge';
import { BlurBand, FooterBand, Island, TitleIsland } from '../Layer/Layer';
import { CloseIsland } from '../Overlay/Overlay';
import { Loadable } from '../Feedback/Skeletons';
import { AutoHeight, DIM, MOTION } from '../motion';
import { LayerScope, useLayer } from '../Layers/LayerStack';
import { chromeBottom, chromeTop } from '../Layers/chrome';
import { Z } from '../Layers/z';
import { useAppLayout } from '../responsive';
export type LayoverDepth = 'page' | 'stack';
export const LAYOVER = {
    page: {
        recede: { scaleX: 0.955, scaleY: 0.975 },
        rest: { scaleX: 1, scaleY: 1 },
        place: 'inset-x-0 bottom-0 top-3 sm-layout:top-4',
        strip: 20,
        radius: 'rounded-[28px]',
        duration: MOTION.layerIn.page.duration,
    },
    stack: {
        recede: { scaleX: 0.93, scaleY: 0.93 },
        rest: { scaleX: 1, scaleY: 1 },
        place: 'inset-x-0 bottom-1 top-10',
        strip: 44,
        radius: 'rounded-[32px]',
        duration: MOTION.layerIn.stack.duration,
    },
} as const;
export interface LayerSpec {
    key: string;
    onClose: () => void;
    label?: string;
    content: ReactNode;
}
export interface LayoverProps {
    layer: LayerSpec | null;
    depth?: LayoverDepth;
    children: ReactNode;
    closeOnScrim?: boolean;
    dim?: boolean;
    className?: string;
    contentClassName?: string;
    contentSurface?: 'ground' | 'tinted' | 'none';
    behind?: 'keep' | 'fade';
    trapFocus?: boolean;
    onExitComplete?: () => void;
    radius?: number;
    selfAnimated?: boolean;
    stepBack?: boolean;
}
export function Layover({ layer, depth = 'page', children, closeOnScrim = true, dim = false, className, contentClassName, contentSurface = 'ground', behind = 'keep', trapFocus = false, onExitComplete, radius, selfAnimated = false, stepBack }: LayoverProps) {
    const reduce = useReducedMotion() ?? false;
    const d = LAYOVER[depth];
    const open = !!layer;
    const back = stepBack ?? open;
    const layerRef = useRef<HTMLDivElement>(null);
    const stack = useLayer({ open, kind: 'layover', refs: [layerRef], onDismiss: () => layer?.onClose(), dismissOnOutside: false, trapFocus });
    useEffect(() => {
        if (open)
            requestAnimationFrame(() => layerRef.current?.focus({ preventScroll: true }));
    }, [open, layer?.key]);
    return (<div data-ds-component="Layover" data-depth={depth} className={cn('relative h-full min-h-0 w-full', className)} style={{ borderRadius: radius ?? 'var(--app-body-radius, 32px)' }}>
      
      <motion.div data-layover-base="" className={cn('absolute inset-0 rounded-[inherit]', contentSurface === 'none' ? 'overflow-visible' : 'overflow-hidden ds-ring [box-shadow:var(--sys-shadow-panel)]', contentSurface === 'tinted' && 'bg-[var(--sys-shell-tint)]', contentSurface === 'ground' && 'bg-bg-solid-base', contentClassName)} style={{
            transformOrigin: 'top center',
            willChange: open ? 'transform' : undefined,
            clipPath: back && !selfAnimated && !reduce ? `inset(-16px -16px calc(100% - ${d.strip}px) -16px)` : 'inset(-16px -16px -16px -16px)',
            transition: `clip-path ${MOTION.recede.duration}s var(--sys-ease-out)`,
        }} animate={back && !reduce ? d.recede : d.rest} transition={MOTION.recede} inert={back || undefined}>
        {behind === 'fade' ? (<motion.div className="h-full w-full" initial={false} animate={{ opacity: back ? 0 : 1 }} transition={MOTION.recede}>
            {children}
          </motion.div>) : children}
      </motion.div>
      <AnimatePresence>
        {back && (<motion.div key="scrim" aria-hidden className={cn('absolute inset-0 rounded-[inherit]', dim && DIM.soft)} style={{ zIndex: Z.band }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={MOTION.scrimSlow} onClick={closeOnScrim ? layer?.onClose : undefined}/>)}
      </AnimatePresence>
      <AnimatePresence onExitComplete={onExitComplete}>
        {layer && (<motion.div key={layer.key} ref={layerRef} role="dialog" aria-modal="true" aria-label={layer.label} {...stack.layerProps} tabIndex={-1} className={cn('absolute flex outline-none', d.place)} style={{ zIndex: Z.layover }} initial={selfAnimated ? false : reduce ? { opacity: 0 } : { y: '100%', opacity: 0.6 }} animate={selfAnimated ? undefined : reduce ? { opacity: 1 } : { y: 0, opacity: 1 }} exit={selfAnimated ? undefined : reduce ? { opacity: 0 } : { y: '100%', opacity: 0.6, transition: MOTION.layerOut }} transition={MOTION.layerIn[depth]}>
            <AiBlockingLayer aiLabel={layer.label}>
              
              
              <div className={cn('relative flex h-full w-full', !selfAnimated && (depth === 'page' ? '[box-shadow:var(--sys-shadow-panel)]' : 'ds-shadow-layer-flush'), !(radius === undefined && depth === 'page') && d.radius)} style={radius === undefined && depth === 'page' ? { borderRadius: 'var(--app-body-radius, 32px)' } : undefined}>
                <LayerScope layer={stack}>{layer.content}</LayerScope>
              </div>
            </AiBlockingLayer>
          </motion.div>)}
      </AnimatePresence>
    </div>);
}
export interface LayerPanelProps {
    title: ReactNode;
    icon?: ReactNode;
    closeDisabled?: boolean;
    onClose: () => void;
    actions?: ReactNode;
    footer?: ReactNode;
    footerVariant?: 'actions' | 'composer';
    surface?: 'ground' | 'tinted';
    contentTheme?: 'inherit' | 'dark';
    ref?: Ref<HTMLDivElement>;
    closePlacement?: 'left' | 'right';
    children: ReactNode;
    scroll?: boolean;
    titleOnPhone?: boolean;
    loading?: boolean;
    skeleton?: ReactNode;
}
export function LayerPanel({ title, icon, onClose, closeDisabled, actions, footer, footerVariant = 'actions', surface = 'ground', contentTheme = 'inherit', ref, closePlacement = 'right', children, scroll = true, loading = false, skeleton, titleOnPhone = true }: LayerPanelProps) {
    const showTitle = useAppLayout() !== 'phone' || titleOnPhone;
    const right = closePlacement === 'right';
    const tinted = surface === 'tinted';
    const header = <>
    {!right && <CloseIsland onClose={onClose} disabled={closeDisabled}/>}
    {showTitle && <TitleIsland title={title} icon={icon} fluid className="min-w-0 shrink"/>}
    <div className={cn('flex items-center gap-2', showTitle ? 'ml-auto shrink-0' : 'min-w-0 flex-1 justify-end')}>
      {actions && <Island size="auto" className="min-w-0 shrink">{actions}</Island>}
      {right && <CloseIsland onClose={onClose} disabled={closeDisabled}/>}
    </div>
  </>;
    return (<div ref={ref} data-ds-component="LayerPanel" data-ds-panel-content-theme={contentTheme === 'dark' ? 'dark' : undefined} className={cn('relative flex h-full w-full flex-col overflow-hidden rounded-[inherit] ds-ring', tinted ? 'bg-[var(--sys-shell-tint)] text-text-primary' : 'bg-bg-solid-base')}>
      <div data-scroll-root="" className={cn('flex min-h-0 w-full flex-1 flex-col gap-3 px-3', scroll ? 'overflow-y-auto overscroll-contain' : 'overflow-hidden')} style={{ paddingTop: chromeTop(8), paddingBottom: chromeBottom(12) }}>
        {scroll ? (<AutoHeight>
            <Loadable loading={loading} skeleton={skeleton}>
              <div className="flex flex-col gap-3">{children}</div>
            </Loadable>
          </AutoHeight>) : (loading ? <Loadable loading skeleton={skeleton}>{null}</Loadable> : <div className="flex min-h-0 flex-1 flex-col gap-3">{children}</div>)}
      </div>
      <BlurBand>{header}</BlurBand>
      {footer && <FooterBand surface={tinted ? 'none' : 'ground'} variant={footerVariant}>{footer}</FooterBand>}
    </div>);
}
