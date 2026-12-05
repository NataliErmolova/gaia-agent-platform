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

/*
  Layover: a panel opened inside an app lays over the app's content, and the content steps back.

    page   the App Store: the content card shrinks to 95.5% x 97.5% from its top edge;
           the new page slides up and rests 12px (16px on wider screens) from the top, full width.
    stack  the Contact Center / customers overlay: the content recedes to 93%, the panel slides up
           and rests 40px from the top, 4px from the bottom (CardStack is this depth, with hugging).

  Layers nest: put another <Layover> around a layer's own content and opening something from inside
  it pushes that layer back the same way, so a stack of three reads as three cards.

  The host fills the box it is given (an app window's body). The content behind is inert and covered
  for Assistant while a layer is open; Escape and a click on the content behind close the top layer only
  (Escape is routed by the layer stack, so a Layover inside a Panel closes before the Panel does).
  Nothing is dimmed unless `dim` is set; a short shadow (ds-shadow-layer-flush) separates the layer and
  fades out inside the gap above it, so the window body never cuts it off.
*/

export type LayoverDepth = 'page' | 'stack';

export const LAYOVER = {
  page: {
    // The container behind narrows at the sides and shows only a strip at the top; the layer takes
    // the container's full width (its size before it stepped back), from just under that strip.
    recede: { scaleX: 0.955, scaleY: 0.975 },
    rest: { scaleX: 1, scaleY: 1 },
    place: 'inset-x-0 bottom-0 top-3 sm-layout:top-4',
    /** How much of the container behind still shows above the layer (its strip; the rest is trimmed). */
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
  /** Identifies the layer; a new key swaps it (the old one slides away, the new one comes up). */
  key: string;
  /** Closes it: from the scrim, Escape, or the panel's own close button. */
  onClose: () => void;
  /** Names it for screen readers and Assistant. */
  label?: string;
  /** What lays over. Usually a `LayerPanel`; anything that fills its box works. */
  content: ReactNode;
}

export interface LayoverProps {
  /** The open layer, or null. */
  layer: LayerSpec | null;
  depth?: LayoverDepth;
  /** The app's own content (it becomes the card that steps back). */
  children: ReactNode;
  /** false: a click on the content behind doesn't close the layer (unsaved forms). */
  closeOnScrim?: boolean;
  /**
   * Dims the content behind (the App Store's 25% black). Off by default: the content only steps back,
   * and the layer separates itself with its blur shadow on the top and sides (the Contact Center way).
   */
  dim?: boolean;
  className?: string;
  /** Classes for the content card (padding, scrolling). */
  contentClassName?: string;
  /**
   * Background of the container that steps back. A Layover always IS that container (its edge, fill
   * and shadow): a layer covers exactly the container it opens from, never what sits around it. Put
   * anything that should stay in place (a head card, a toolbar) outside the Layover.
   * `none`: the content is several containers side by side (an editor's columns), each drawing its own
   * edge and fill; they step back together and nothing is drawn around them.
   */
  contentSurface?: 'ground' | 'tinted' | 'none';
  /** `fade`: the card behind keeps its frame but hides its contents, so a translucent layer never shows them through. */
  behind?: 'keep' | 'fade';
  /** Keep keyboard traversal in the layer while it is open. */
  trapFocus?: boolean;
  onExitComplete?: () => void;
  /**
   * Corner radius of the content card, px (default: the app body's, `--app-body-radius`: 24 inside a window). A Layover nested inside a layer
   * takes the layer's: 28 for `page`, 32 for `stack`.
   */
  radius?: number;
  /**
   * The layer animates itself (a card that grows into the page, the App Store's morph): Layover then
   * neither slides it nor draws its shadow, and only steps the content back. The layer is removed as
   * soon as `layer` goes null, so finish the close first, then clear it.
   */
  selfAnimated?: boolean;
  /** Overrides when the content steps back (default: while a layer is open). For a self-animated
   * layer that is closing, set it false at the start of the close so the content comes forward with it. */
  stepBack?: boolean;
}

export function Layover({ layer, depth = 'page', children, closeOnScrim = true, dim = false, className, contentClassName, contentSurface = 'ground', behind = 'keep', trapFocus = false, onExitComplete, radius, selfAnimated = false, stepBack }: LayoverProps) {
  const reduce = useReducedMotion() ?? false;
  const d = LAYOVER[depth];
  const open = !!layer;
  const back = stepBack ?? open;
  const layerRef = useRef<HTMLDivElement>(null);
  // The layer stack routes Escape to the top layer (this one, unless something opened from it is
  // above); the scrim below handles the press on the content behind. Focus goes back on close.
  const stack = useLayer({ open, kind: 'layover', refs: [layerRef], onDismiss: () => layer?.onClose(), dismissOnOutside: false, trapFocus });

  // Move focus into the layer when it opens (and when it is swapped), so Escape and Tab start there.
  useEffect(() => {
    if (open) requestAnimationFrame(() => layerRef.current?.focus({ preventScroll: true }));
  }, [open, layer?.key]);

  return (
    // Without a radius it takes the app body's (24px inside a window, 32 elsewhere); the page layer is the same size and radius.
    <div data-ds-component="Layover" data-depth={depth} className={cn('relative h-full min-h-0 w-full', className)} style={{ borderRadius: radius ?? 'var(--app-body-radius, 32px)' }}>
      {/* The content card carries its own border, so it steps back border and all. */}
      <motion.div
        data-layover-base=""
        className={cn('absolute inset-0 rounded-[inherit]', contentSurface === 'none' ? 'overflow-visible' : 'overflow-hidden ds-ring [box-shadow:var(--sys-shadow-panel)]', contentSurface === 'tinted' && 'bg-[var(--sys-shell-tint)]', contentSurface === 'ground' && 'bg-bg-solid-base', contentClassName)}
        // Stepped back, the container shows only its strip above the layer: the rest is trimmed away, so
        // a translucent layer never shows the shrunk container's outline through it (no stacked look).
        style={{
          transformOrigin: 'top center',
          willChange: open ? 'transform' : undefined,
          clipPath: back && !selfAnimated && !reduce ? `inset(-16px -16px calc(100% - ${d.strip}px) -16px)` : 'inset(-16px -16px -16px -16px)',
          transition: `clip-path ${MOTION.recede.duration}s var(--sys-ease-out)`,
        }}
        animate={back && !reduce ? d.recede : d.rest}
        transition={MOTION.recede}
        inert={back || undefined}
      >
        {behind === 'fade' ? (
          <motion.div className="h-full w-full" initial={false} animate={{ opacity: back ? 0 : 1 }} transition={MOTION.recede}>
            {children}
          </motion.div>
        ) : children}
      </motion.div>
      <AnimatePresence>
        {back && (
          <motion.div
            key="scrim"
            aria-hidden
            className={cn('absolute inset-0 rounded-[inherit]', dim && DIM.soft)}
            style={{ zIndex: Z.band }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={MOTION.scrimSlow}
            onClick={closeOnScrim ? layer?.onClose : undefined}
          />
        )}
      </AnimatePresence>
      <AnimatePresence onExitComplete={onExitComplete}>
        {layer && (
          <motion.div
            key={layer.key}
            ref={layerRef}
            role="dialog"
            aria-modal="true"
            aria-label={layer.label}
            {...stack.layerProps}
            tabIndex={-1}
            className={cn('absolute flex outline-none', d.place)}
            style={{ zIndex: Z.layover }}
            initial={selfAnimated ? false : reduce ? { opacity: 0 } : { y: '100%', opacity: 0.6 }}
            animate={selfAnimated ? undefined : reduce ? { opacity: 1 } : { y: 0, opacity: 1 }}
            exit={selfAnimated ? undefined : reduce ? { opacity: 0 } : { y: '100%', opacity: 0.6, transition: MOTION.layerOut }}
            transition={MOTION.layerIn[depth]}
          >
            <AiBlockingLayer aiLabel={layer.label}>
              {/* No border or fill here: the content draws them (LayerPanel, or a nested Layover's card), so a
                  layer that opens something itself steps back border and all (the App Store rule). */}
              {/* page: the panel shadow all around (it reaches 8px, the room the window leaves); stack: the flush top shadow. */}
              <div className={cn('relative flex h-full w-full', !selfAnimated && (depth === 'page' ? '[box-shadow:var(--sys-shadow-panel)]' : 'ds-shadow-layer-flush'), !(radius === undefined && depth === 'page') && d.radius)}
                style={radius === undefined && depth === 'page' ? { borderRadius: 'var(--app-body-radius, 32px)' } : undefined}>
                <LayerScope layer={stack}>{layer.content}</LayerScope>
              </div>
            </AiBlockingLayer>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export interface LayerPanelProps {
  title: ReactNode;
  icon?: ReactNode;
  closeDisabled?: boolean;
  onClose: () => void;
  /** Buttons on their own island in the header. */
  actions?: ReactNode;
  /** Content on the measured band over the bottom of the scroller. */
  footer?: ReactNode;
  /** Composer content owns its card and floats on a masked background blur. */
  footerVariant?: 'actions' | 'composer';
  surface?: 'ground' | 'tinted';
  contentTheme?: 'inherit' | 'dark';
  ref?: Ref<HTMLDivElement>;
  closePlacement?: 'left' | 'right';
  /**
   * The layer's content. To open something from inside a layer, wrap the whole LayerPanel in another
   * <Layover radius={28}> as the layer's content: the panel then steps back like the app did.
   */
  children: ReactNode;
  /** false: the body doesn't scroll and its content fills the panel's height (a frame, a canvas). */
  scroll?: boolean;
  /** false: a phone header leaves the title out (the layer keeps it as its label), so a crowded set of actions fits. */
  titleOnPhone?: boolean;
  /** Shows a skeleton until the layer's content is ready. */
  loading?: boolean;
  skeleton?: ReactNode;
}

/** The layer draws its own surface and stays in the same flow as its measured chrome. */
export function LayerPanel({ title, icon, onClose, closeDisabled, actions, footer, footerVariant = 'actions', surface = 'ground', contentTheme = 'inherit', ref, closePlacement = 'right', children, scroll = true, loading = false, skeleton, titleOnPhone = true }: LayerPanelProps) {
  const showTitle = useAppLayout() !== 'phone' || titleOnPhone;
  const right = closePlacement === 'right';
  const tinted = surface === 'tinted';
  const header = <>
    {!right && <CloseIsland onClose={onClose} disabled={closeDisabled} />}
    {showTitle && <TitleIsland title={title} icon={icon} fluid className="min-w-0 shrink" />}
    <div className={cn('flex items-center gap-2', showTitle ? 'ml-auto shrink-0' : 'min-w-0 flex-1 justify-end')}>
      {actions && <Island size="auto" className="min-w-0 shrink">{actions}</Island>}
      {right && <CloseIsland onClose={onClose} disabled={closeDisabled} />}
    </div>
  </>;
  return (
    <div ref={ref} data-ds-component="LayerPanel" data-ds-panel-content-theme={contentTheme === 'dark' ? 'dark' : undefined}
      className={cn('relative flex h-full w-full flex-col overflow-hidden rounded-[inherit] ds-ring',
        tinted ? 'bg-[var(--sys-shell-tint)] text-text-primary' : 'bg-bg-solid-base')}>
      <div
        data-scroll-root=""
        className={cn('flex min-h-0 w-full flex-1 flex-col gap-3 px-3', scroll ? 'overflow-y-auto overscroll-contain' : 'overflow-hidden')}
        style={{ paddingTop: chromeTop(8), paddingBottom: chromeBottom(12) }}
      >
        {scroll ? (
          <AutoHeight>
            <Loadable loading={loading} skeleton={skeleton}>
              <div className="flex flex-col gap-3">{children}</div>
            </Loadable>
          </AutoHeight>
        ) : (
          // Not scrolling: the content fills the panel's height (a frame, a canvas, a map).
          loading ? <Loadable loading skeleton={skeleton}>{null}</Loadable> : <div className="flex min-h-0 flex-1 flex-col gap-3">{children}</div>
        )}
      </div>
      <BlurBand>{header}</BlurBand>
      {footer && <FooterBand surface={tinted ? 'none' : 'ground'} variant={footerVariant}>{footer}</FooterBand>}
    </div>
  );
}
