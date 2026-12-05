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

/*
  Every modal and panel shell of the website, rebuilt once on the site's layers:

    Modal       the CompactModal pattern (97 files)
    Dialog      the ConfirmModal pattern (30 files): a decision with Cancel and a named action
    Sheet       a side panel for create / edit / details beside the content
    CardStack   the EditorPanel pattern (10 files): the page recedes, a full panel slides up over it
    AppWindow   (Layout.tsx) the WidgeraModal app window (37 files) with the App Store layered page

  One depth stack for all of them (components/agents/surfaces.ts, app-layering rules):

    window frame   glass, gradient edge, blurred: holds the title and close islands
    body           the grey base as its OWN bordered card (so it can recede under a layer later)
    section        white cards, one per block of content (`Section` from Layer)
    well > pill    the rows inside a section
    footer island  the actions, on a glass island over a frosted band at the body's bottom

  All of them go through the layer stack (Layers/LayerStack): z-index, Escape (top layer only),
  outside press, focus trap and return, scroll lock. They portal with data-widgera-nested-modal so they
  work inside an open app window, and wrap their content in AiBlockingLayer so Aiva knows the page
  behind is covered.

  Modal, Dialog, Sheet and CardStack are deprecated (see Overlay.contract.ts): new code uses Panel
  (dialog / sheet), Confirm and Layover. They keep their looks and now behave like those.
*/

/** @deprecated Use `EASE_OUT` from motion.tsx (the same curve). */
export const OVERLAY_EASE = EASE_OUT;

/** A legacy shell's registration with the layer stack (dialog form, page scroll locked, focus trapped). */
function useShellLayer(open: boolean, onDismiss: () => void, ref: RefObject<HTMLDivElement | null>, { escape = true, outside = true }: { escape?: boolean; outside?: boolean } = {}): LayerHandle & { shown: boolean } {
  // An outer AnimatePresence that unmounts the shell closes it (the exit plays through `propagate`).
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

/** The glass frame. It carries no position: each user places it (`relative`, `fixed`, `absolute`). */
const FRAME = 'rounded-[32px] ds-ring bg-bg-opacity-base-quaternary p-2 shadow-depth-4 outline-none backdrop-blur-[24px]';
/** The body card. Opaque, carries its own border; no backdrop-filter inside its rounded clip. */
const BODY = 'relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[26px] ds-ring bg-bg-solid-base';
/** The glass window frame and the opaque body card every overlay is made of (Panel builds on them). */
export const OVERLAY_FRAME = FRAME;
export const OVERLAY_BODY = BODY;

/** The 14px close cross. Inside a Button pass `iconSize={14}` (the Button sizes its glyphs). */
export const CloseGlyph = (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3.5">
    <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/** The round close button on a glass island, as on every window. */
export function CloseIsland({ onClose, label = 'Close', disabled }: { onClose: () => void; label?: string; disabled?: boolean }) {
  return (
    <Island size="auto">
      <Button intent="white" shape="pill" size="sm" icon={CloseGlyph} iconSize={14} aria-label={label} ai={{ label, effect: 'view' }} disabled={disabled} onClick={onClose} />
    </Island>
  );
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

/** The inside of a Modal or Sheet: the title-bar islands, the body card, the footer island. */
function ShellInside({ title, subtitle, icon, iconColor, headerActions, footer, onClose, titleId, bodyPadding, bodyClassName, loading = false, skeleton, children }: FrameProps) {
  const foot = useFooterClearance();
  return (
    <>
      <div className="flex items-center gap-2 p-1">
        <span id={titleId} className="contents">
          <TitleIsland icon={icon} iconBg={iconColor} title={title} subtitle={subtitle} className="min-w-0 max-w-full" />
        </span>
        <div className="ml-auto flex items-center gap-2">
          {headerActions && <Island size="auto">{headerActions}</Island>}
          {onClose && <CloseIsland onClose={onClose} />}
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
    </>
  );
}

function Scrim({ dim = DIM.soft, zIndex }: { dim?: string; zIndex: number }) {
  return <motion.div aria-hidden className={cn('fixed inset-0', dim)} style={{ zIndex }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={MOTION.scrim} />;
}

/* ─────────────────────────────── Modal ─────────────────────────────── */

const MODAL_WIDTH = { sm: 420, md: 560, lg: 760, xl: 960 };

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Glyph in the title disc. */
  icon?: ReactNode;
  /** Tailwind bg class for the disc (default the primary indigo). */
  iconColor?: string;
  size?: keyof typeof MODAL_WIDTH;
  /** Buttons on their own island in the title bar, before the close island. */
  headerActions?: ReactNode;
  /** The actions, on a glass island over the bottom of the body (Cancel, then the primary). */
  footer?: ReactNode;
  /** false hides the close island (the caller closes it some other way). */
  closable?: boolean;
  /** false keeps it open on a click outside (forms with unsaved input). */
  closeOnScrim?: boolean;
  /** Body padding in px; 0 for content that runs edge to edge. */
  bodyPadding?: number;
  /** Classes for the scrolling body (a different fill, the app's own padding). */
  bodyClassName?: string;
  /** Shows a skeleton in the body (default: two section cards) until the content is ready. */
  loading?: boolean;
  /** A skeleton shaped like this modal's content (SkeletonFields for a form, SkeletonPills for a list). */
  skeleton?: ReactNode;
  /** Overrides the size's width, as a CSS length ("800px", "90vw"). */
  maxWidth?: number | string;
  /** The tallest the window grows before its body scrolls, as a CSS length (default: the screen). */
  maxHeight?: string;
  /** The blocks of content: give each its own `Section` (white card) on the grey body. */
  children: ReactNode;
}

/**
 * The modal: glass window frame with the title and close islands, a grey body card holding white
 * section cards, and the actions on a floating island. On phones it sits at the bottom. Replaces
 * CompactModal, ModalSurface and the hand-built fixed overlays.
 */
export function Modal({ open, onClose, title, subtitle, icon, iconColor, size = 'sm', headerActions, footer, closable = true, closeOnScrim = true, bodyPadding = 12, bodyClassName, maxWidth, maxHeight, loading, skeleton, children }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const reduce = useReducedMotion();
  // closeOnScrim={false} keeps it open on presses outside (it used to close on every press).
  const layer = useShellLayer(open, onClose, ref, { escape: closable, outside: closable && closeOnScrim });
  return (
    <FloatingPortal>
      <AnimatePresence propagate>
        {layer.shown && (
          <AiBlockingLayer key="layer" aiLabel={typeof title === 'string' ? title : undefined}>
            <Scrim zIndex={layer.zIndex} />
            <div className="pointer-events-none fixed inset-0 flex items-end justify-center p-2 sm-layout:items-center sm-layout:p-6" style={{ zIndex: layer.zIndex + 1 }}>
              <motion.div
                ref={ref}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                data-ds-component="Modal"
                {...layer.layerProps}
                tabIndex={-1}
                className={cn('pointer-events-auto relative flex max-h-[min(820px,calc(100dvh-16px))] w-full flex-col gap-1 sm-layout:max-h-[min(820px,calc(100dvh-96px))]', FRAME)}
                style={{ maxWidth: maxWidth ?? MODAL_WIDTH[size], ...(maxHeight ? { maxHeight } : {}) }}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
                transition={MOTION.modal}
              >
                <LayerScope layer={layer}>
                <ShellInside
                  title={title}
                  subtitle={subtitle}
                  icon={icon}
                  iconColor={iconColor}
                  headerActions={headerActions}
                  footer={footer}
                  onClose={closable ? onClose : undefined}
                  titleId={titleId}
                  bodyPadding={bodyPadding}
                  bodyClassName={bodyClassName}
                  loading={loading}
                  skeleton={skeleton}
                >
                  {children}
                </ShellInside>
                </LayerScope>
              </motion.div>
            </div>
          </AiBlockingLayer>
        )}
      </AnimatePresence>
    </FloatingPortal>
  );
}

/* ─────────────────────────────── Dialog ─────────────────────────────── */

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** A question that names the decision ("Delete this campaign?"). */
  title: ReactNode;
  /** One or two sentences on the consequence. */
  description?: ReactNode;
  icon?: ReactNode;
  tone?: 'default' | 'danger';
  /** The confirming button repeats the verb of the title ("Delete campaign"). */
  confirmLabel: string;
  onConfirm: () => void;
  cancelLabel?: string;
  loading?: boolean;
  /** Extra content under the text (a field, a typed confirmation). */
  children?: ReactNode;
}

/**
 * A decision that is important or can't be undone. Glass frame → grey body card → the question on
 * a white card (disc, title, consequence) → the two actions on the grey body under it.
 */
export function Dialog({ open, onClose, title, description, icon, tone = 'default', confirmLabel, onConfirm, cancelLabel = 'Cancel', loading, children }: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const reduce = useReducedMotion();
  const layer = useShellLayer(open, onClose, ref, { escape: !loading, outside: !loading });
  return (
    <FloatingPortal>
      <AnimatePresence propagate>
        {layer.shown && (
          <AiBlockingLayer key="layer" aiLabel={typeof title === 'string' ? title : undefined}>
            <Scrim dim={DIM.confirm} zIndex={layer.zIndex} />
            <div className="pointer-events-none fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: layer.zIndex + 1 }}>
              <motion.div
                ref={ref}
                role="alertdialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={description ? descId : undefined}
                data-ds-component="Dialog"
                {...layer.layerProps}
                tabIndex={-1}
                className={cn('pointer-events-auto relative w-full max-w-[420px]', FRAME)}
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                transition={MOTION.confirm}
              >
                <LayerScope layer={layer}>
                <div className={cn(BODY, 'gap-3 p-3')}>
                  <div className="relative flex flex-col gap-3 rounded-4xl ds-ring bg-bg-solid-primary p-5 [box-shadow:var(--sys-shadow-raised)]">
                    {icon && (
                      <TitleDisc
                        icon={icon}
                        className="size-10"
                        iconBg={tone === 'danger' ? 'bg-red-fill-quaternary' : 'bg-primary-fill-quaternary'}
                        iconFg={tone === 'danger' ? 'text-red-shades-base' : 'text-primary-shades-base'}
                      />
                    )}
                    <h2 id={titleId} className="lg-typography text-text-primary">
                      {title}
                    </h2>
                    {description && (
                      <p id={descId} className="md-typography text-text-secondary">
                        {description}
                      </p>
                    )}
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
          </AiBlockingLayer>
        )}
      </AnimatePresence>
    </FloatingPortal>
  );
}

/* ─────────────────────────────── Sheet ─────────────────────────────── */

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  iconColor?: string;
  /** Buttons on their own island in the title bar. */
  actions?: ReactNode;
  /** The actions, on a glass island over the bottom of the body. */
  footer?: ReactNode;
  /** `right` on wide screens; `bottom` for phones. */
  side?: 'right' | 'bottom';
  width?: number;
  /** Shows a skeleton until the content is ready. */
  loading?: boolean;
  skeleton?: ReactNode;
  children: ReactNode;
}

/** A side panel for a focused task beside the content: the Modal's layers, docked to an edge. */
export function Sheet({ open, onClose, title, description, icon, iconColor, actions, footer, side = 'right', width = 460, loading, skeleton, children }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const reduce = useReducedMotion();
  const layer = useShellLayer(open, onClose, ref);
  const fromRight = side === 'right';
  return (
    <FloatingPortal>
      <AnimatePresence propagate>
        {layer.shown && (
          <AiBlockingLayer key="layer" aiLabel={typeof title === 'string' ? title : undefined}>
            <Scrim zIndex={layer.zIndex} />
            <motion.div
              ref={ref as RefObject<HTMLDivElement>}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              data-ds-component="Sheet"
              {...layer.layerProps}
              tabIndex={-1}
              className={cn('fixed flex flex-col gap-1', FRAME, fromRight ? 'bottom-2 right-2 top-2' : 'inset-x-2 bottom-2 max-h-[85vh]')}
              style={{ zIndex: layer.zIndex + 1, ...(fromRight ? { width: `min(${width}px, calc(100vw - 16px))` } : {}) }}
              {...((reduce
                ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
                : fromRight
                  ? { initial: { x: '105%' }, animate: { x: 0 }, exit: { x: '105%' } }
                  : { initial: { y: '105%' }, animate: { y: 0 }, exit: { y: '105%' } }) as HTMLMotionProps<'div'>)}
              transition={MOTION.sheet}
            >
              <LayerScope layer={layer}>
                <ShellInside title={title} subtitle={description} icon={icon} iconColor={iconColor} headerActions={actions} footer={footer} onClose={onClose} titleId={titleId} bodyPadding={12} loading={loading} skeleton={skeleton}>
                  {children}
                </ShellInside>
              </LayerScope>
            </motion.div>
          </AiBlockingLayer>
        )}
      </AnimatePresence>
    </FloatingPortal>
  );
}

/* ─────────────────────────────── CardStack ─────────────────────────────── */

export interface StackPanel {
  /** Identifies the panel; changing it animates the swap. */
  key: string;
  title: ReactNode;
  onClose: () => void;
  actions?: ReactNode;
  /** Pinned to the centre of the header (a tab bar). */
  center?: ReactNode;
  /** `left` like EditorPanel; `right` for overlays over a list (the customers-center rule). */
  closePlacement?: 'left' | 'right';
  /** The actions, on a glass island over the bottom of the panel. */
  footer?: ReactNode;
  /** Shows a skeleton until the record is ready. */
  loading?: boolean;
  skeleton?: ReactNode;
  content: ReactNode;
}

/** How tall a panel is: `hug` its content (default), `fill` the box its host gives it, or a px height. */
export type PanelHeight = 'hug' | 'fill' | number;

export interface CardStackProps {
  panel: StackPanel | null;
  /** The page behind the panel. */
  children: ReactNode;
  /**
   * `hug` (default): the stack is as tall as the page, or the open panel if that is taller.
   * `fill`: it fills its host (give the host a height), as in a full app window. A number: that many px.
   */
  height?: PanelHeight;
  /**
   * Scrolls the open panel's content inside the panel. With `hug` the panel grows up to `maxHeight`
   * and scrolls past it; with `fill` or a px height it scrolls inside that height. Off, everything shows
   * (`hug`) or the overflow is clipped (fixed heights).
   */
  scroll?: boolean;
  /** The tallest a hugging, scrolling panel grows, in px (default 560). */
  maxHeight?: number;
  /** Dims the page behind. Off by default (the Contact Center only steps it back). */
  dim?: boolean;
  className?: string;
}

/**
 * The card-stack overlay (EditorPanel and its hosts). The page is its own bordered card; when a
 * panel opens it recedes to 0.93 from its top edge, and the panel (another bordered
 * card) slides up over it, 40px from the top. Width always matches the content behind.
 */
export function CardStack({ panel, children, height = 'hug', scroll = false, maxHeight = 560, dim = false, className }: CardStackProps) {
  const reduce = useReducedMotion();
  const foot = useFooterClearance();
  const open = !!panel;
  const right = panel?.closePlacement === 'right';
  const fixed = height !== 'hug';
  const scrolls = scroll ? 'overflow-y-auto overscroll-contain' : fixed ? 'overflow-hidden' : '';
  return (
    <div
      data-ds-component="CardStack"
      data-height={typeof height === 'number' ? 'px' : height}
      // Both cards share one grid cell, so the stack hugs whichever of them is taller.
      className={cn('relative grid w-full', fixed && 'grid-rows-[minmax(0,1fr)]', height === 'fill' && 'h-full', className)}
      style={typeof height === 'number' ? { height } : undefined}
    >
      <motion.div
        className={cn('relative min-h-0 w-full overflow-hidden rounded-[32px] ds-ring bg-bg-solid-base [grid-area:1/1]', fixed && 'h-full')}
        style={{ transformOrigin: 'top center' }}
        animate={open && !reduce ? { scale: 0.93 } : { scale: 1 }}
        transition={MOTION.recedeStack}
        inert={open || undefined}
      >
        <div className={cn(fixed && 'h-full', fixed && (scroll ? 'overflow-y-auto' : 'overflow-hidden'))}>{children}</div>
        <AnimatePresence>
          {open && dim && <motion.div className={cn('absolute inset-0', DIM.soft)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={MOTION.scrimSlow} />}
        </AnimatePresence>
      </motion.div>
      <AnimatePresence>
        {panel && (
          <motion.div
            key={panel.key}
            role="region"
            aria-label={typeof panel.title === 'string' ? panel.title : undefined}
            className={cn('mb-1 mt-10 flex min-h-0 [grid-area:1/1]', fixed ? 'self-stretch' : 'self-start')}
            style={{ zIndex: Z.raised }}
            initial={reduce ? { opacity: 0 } : { y: '100vh' }}
            animate={reduce ? { opacity: 1 } : { y: 0 }}
            exit={reduce ? { opacity: 0 } : { y: '100vh' }}
            transition={MOTION.layerIn.stack}
          >
            {/* Opaque body and no backdrop-filter inside the rounded clip (website CLAUDE.md: blur escapes
                the clip in Chromium); the frosted look lives only on the masked bands. */}
            <div className="relative flex min-h-0 w-full flex-col overflow-hidden rounded-[32px] ds-ring bg-bg-solid-base ds-shadow-layer-flush">
              <div
                data-scroll-root=""
                className={cn('flex min-h-0 w-full flex-1 flex-col gap-3 px-3', scrolls)}
                // The header band publishes its height (--ds-chrome-top); the content starts 8px under it.
                style={{ paddingTop: chromeTop(8), paddingBottom: 12 + foot.clearance, maxHeight: !fixed && scroll ? maxHeight : undefined }}
              >
                <Loadable loading={!!panel.loading} skeleton={panel.skeleton}>
                  <div className="flex flex-col gap-3">{panel.content}</div>
                </Loadable>
              </div>
              <BlurBand>
                {!right && <CloseIsland onClose={panel.onClose} />}
                <Island pad="label" className="min-w-0">
                  <span className="md-typography truncate font-semibold text-text-primary">{panel.title}</span>
                </Island>
                {(panel.actions || right) && (
                  <div className="ml-auto flex items-center gap-2">
                    {panel.actions && <Island size="auto">{panel.actions}</Island>}
                    {right && <CloseIsland onClose={panel.onClose} />}
                  </div>
                )}
                {panel.center && <div className="absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 sm-layout:block">{panel.center}</div>}
              </BlurBand>
              {panel.footer && <FooterBand onHeight={foot.onHeight}>{panel.footer}</FooterBand>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
