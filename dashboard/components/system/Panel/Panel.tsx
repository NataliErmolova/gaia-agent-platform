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

/*
  Panel: every panel and dialog of the website, one component with one API. It replaces CompactModal
  (100 files), ModalSurface, the layers Sheet, BoardSheet, the hand-built fixed overlays in publish/
  and shared/modal (fixed px widths that overflow on phones) and the phone switch AgentEditorOverlay
  does by hand.

    desktop / tablet            phone (below 768px)
    form="dialog"   centred     bottom sheet, full width, swipe down to close
    form="sheet"    right edge  bottom sheet
    form="anchored" at the      bottom sheet
                    control that opened it

  Same slots in every form: title (+ icon, subtitle), header actions, the body (scrolls under the
  header), a footer on a floating island (Save / Cancel) that the body always clears, loading.

  Confirm: the decision before something that can't be undone (a delete). A small tray at the
  control that asked on desktop and tablet, a centred dialog on a phone; optionally "type the name
  to confirm". Replaces ConfirmModal and the 4 hand-built delete confirms.

  `container`: draw it inside that box instead of over the whole screen (a preview, or a panel kept
  inside one app's window). `layout`: force a device's form (previews).
*/

export type PanelForm = 'dialog' | 'sheet' | 'anchored' | 'column';
export type PanelPhoneForm = 'bottom-sheet' | 'dialog';
export type PanelSize = 'sm' | 'md' | 'lg' | 'xl';

const WIDTH: Record<PanelSize, number> = { sm: 420, md: 560, lg: 760, xl: 960 };
const SHEET_WIDTH: Record<PanelSize, number> = { sm: 380, md: 460, lg: 560, xl: 680 };
/** Room the anchored form keeps from its control and from the edges, px. */
const GAP = 8;
const EDGE = 12;
const PANEL_FRAME = 'rounded-[var(--ds-radius-max)] ds-ring bg-[var(--sys-shell-tint)] p-2 shadow-depth-4 outline-none';
// The body publishes its corner as --app-body-radius, so a section or card inside follows it (24 in 24),
// never the app window's 32px fallback that would cut into its content (2026-12-02).
const PANEL_BODY = 'relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--ds-radius-7xl)] [--app-body-radius:var(--ds-radius-7xl)] bg-bg-solid-base text-text-primary';

/* ─────────────────────────────── The layer every form stands on ─────────────────────────────── */

type Placement =
  | { kind: 'center' }
  | { kind: 'right'; width: number }
  | { kind: 'bottom' }
  | { kind: 'column' }
  | { kind: 'anchored'; anchor: () => HTMLElement | null; width: number; align: 'start' | 'end' };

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
  /** The anchored form has no dim: it reads as part of the page it opened from. */
  dim?: boolean;
  /** Sizes the box (the frame classes come from the caller). */
  frameClassName: string;
  frameStyle?: CSSProperties;
  dataComponent: string;
  contentTheme?: 'inherit' | 'dark';
  /** Grow out of this element and back into it (a card opening into its panel). */
  origin?: () => HTMLElement | null;
  /** Where focus goes back on close (default: what had it when it opened). */
  returnTo?: () => HTMLElement | null;
  onExitComplete?: () => void;
  children: (parts: { dragHandle: (event: React.PointerEvent) => void }) => ReactNode;
}

/** Where an anchored panel goes: under its control (over it when there's no room), inside the bounds. */
function anchoredBox(anchor: HTMLElement | null, container: HTMLElement | null | undefined, width: number, align: 'start' | 'end'): CSSProperties | null {
  if (!anchor) return null;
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

/** The frame: a motion box that, given an origin, grows out of it (it owns its element, so the expand
    measures it on the same commit it mounts). */
function FrameBox({ origin, frameRef, ...rest }: HTMLMotionProps<'div'> & { origin?: () => HTMLElement | null; frameRef: RefObject<HTMLDivElement | null> }) {
  return origin ? <ExpandingFrame origin={origin} frameRef={frameRef} {...rest} /> : <motion.div ref={frameRef} {...rest} />;
}
function ExpandingFrame({ origin, frameRef, ...rest }: HTMLMotionProps<'div'> & { origin: () => HTMLElement | null; frameRef: RefObject<HTMLDivElement | null> }) {
  const own = useRef<HTMLDivElement>(null);
  useExpand(own, { origin, contentSelector: '[data-expand-content]' });
  return (
    <motion.div
      ref={node => {
        own.current = node;
        frameRef.current = node;
      }}
      {...rest}
    />
  );
}

function Layer({ open, onClose, closable, closeOnScrim, placement, container, role, labelledBy, describedBy, aiLabel, dim = true, frameClassName, frameStyle, dataComponent, contentTheme, origin, returnTo, onExitComplete, children }: LayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const drag = useDragControls();
  const [box, setBox] = useState<CSSProperties | null>(null);
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);
  // A parent that unmounts us (an outer AnimatePresence) closes us too: the exit still plays
  // (`propagate` below), and we leave the stack at once.
  const present = useIsPresent();
  const shown = open && present;
  const [retained, setRetained] = useState(false);
  useLayoutEffect(() => { if (shown) setRetained(true); }, [shown]);
  const exitComplete = () => {
    if (shown) return;
    setRetained(false);
    onExitComplete?.();
  };
  // Escape (top layer only, after any field that used it), a press outside, focus in / trapped /
  // back to the trigger, the page's scroll and our z all come from the layer stack.
  const layer = useLayer({
    open: shown,
    kind: placement.kind === 'center' ? 'dialog' : placement.kind === 'anchored' ? 'popover' : 'sheet',
    refs: [ref],
    onDismiss: () => onClose(),
    dismissOnEscape: closable,
    // Inside a container the scrim covers only that box: it alone counts as outside.
    dismissOnOutside: closable && closeOnScrim && !container,
    trapFocus: true,
    lockScroll: !container,
    initialFocus: 'first',
    returnFocus: returnTo ? () => returnTo() : true,
  });
  // Measured once per opening, from where the control is then.
  useLayoutEffect(() => {
    if (open && placement.kind === 'anchored') setBox(anchoredBox(placement.anchor(), container, placement.width, placement.align));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!mounted || (!shown && !retained)) return null;
  const pos = container ? 'absolute' : 'fixed';
  const bottom = placement.kind === 'bottom';
  // Every form moves with a named preset of the system's motion (or grows out of its origin).
  const presetMotion = () =>
    placement.kind === 'bottom'
      ? motionPreset('sheet', { side: 'bottom', reduced: reduce })
      : placement.kind === 'right'
        ? motionPreset('sheet', { side: 'right', reduced: reduce })
        : placement.kind === 'anchored'
          ? motionPreset('pop', { side: 'bottom', reduced: reduce })
          : motionPreset('dialog', { reduced: reduce });
  const frameMotion = origin ? {} : (({ style: _s, ...m }) => m)(presetMotion());
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (closable && (info.offset.y > 120 || info.velocity.y > 600)) onClose();
  };
  const placeClass =
    placement.kind === 'column' ? 'inset-0'
      : placement.kind === 'center'
      ? 'inset-0 m-auto h-fit max-h-[calc(100%-32px)] w-[calc(100%-32px)]'
      : placement.kind === 'right'
        ? 'bottom-2 right-2 top-2 w-[calc(100%-16px)]'
        : placement.kind === 'bottom'
          ? 'inset-x-2 bottom-2 max-h-[calc(100%-56px)] pb-[env(safe-area-inset-bottom,0px)]'
          : '';
  const placeStyle: CSSProperties =
    placement.kind === 'right' ? { maxWidth: placement.width } : placement.kind === 'anchored' ? { ...(box ?? { visibility: 'hidden' }) } : {};

  const content = (
    <AnimatePresence propagate onExitComplete={exitComplete}>
      {shown && (
        <AiBlockingLayer key="layer" aiLabel={aiLabel}>
          <motion.div
            aria-hidden
            data-panel-scrim=""
            className={cn(pos, 'inset-0 rounded-[inherit]', dim ? DIM.dialog : 'bg-transparent')}
            style={{ zIndex: layer.zIndex }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={MOTION.scrim}
            // Outside a container the stack handles the press (pointerdown); inside one, only this box is outside.
            onClick={() => container && closeOnScrim && closable && onClose()}
          />
          <FrameBox
            origin={origin}
            frameRef={ref}
            role={role}
            aria-modal="true"
            aria-labelledby={labelledBy}
            aria-describedby={describedBy}
            data-ds-component={dataComponent}
            data-ds-panel-content-theme={contentTheme === 'dark' ? 'dark' : undefined}
            {...layer.layerProps}
            tabIndex={-1}
            className={cn(pos, 'pointer-events-auto flex flex-col', placeClass, frameClassName)}
            style={{ ...placeStyle, ...frameStyle, zIndex: layer.zIndex + 1 }}
            {...frameMotion}
            drag={bottom && !reduce ? 'y' : false}
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={onDragEnd}
          >
            <LayerScope layer={layer}>{children({ dragHandle: event => bottom && drag.start(event) })}</LayerScope>
          </FrameBox>
        </AiBlockingLayer>
      )}
    </AnimatePresence>
  );
  return createPortal(<div data-widgera-nested-modal="true">{content}</div>, container ?? document.body);
}

/* ─────────────────────────────── Panel ─────────────────────────────── */

export interface PanelProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  /** A count in a small badge after the title (TitleIsland `count`). */
  count?: number;
  /** Glyph in the title disc. */
  icon?: ReactNode;
  /** The title disc's fill, a Tailwind bg class (default the primary indigo). */
  iconBg?: string;
  /** @deprecated Use `iconBg` (it is the disc's fill, not the glyph's colour). */
  iconColor?: string;
  /** The desktop and tablet form. Default `dialog`. */
  form?: PanelForm;
  /** The phone form. Default `bottom-sheet`. */
  phoneForm?: PanelPhoneForm;
  /** Opt into the same sheet or dialog treatment on tablet-sized app windows. */
  tabletForm?: PanelPhoneForm;
  /** The control it opens from (`form="anchored"`; also where focus returns). */
  anchor?: () => HTMLElement | null;
  /** Which edge of the control an anchored panel lines up with. Default `end`. */
  align?: 'start' | 'end';
  size?: PanelSize;
  /** Buttons on their own island in the header, before the close. */
  headerActions?: ReactNode;
  /** Actions on a floating island at the foot (Cancel, then the primary). The body always clears it. */
  footer?: ReactNode;
  /** Inline footers reserve space for a composer; floating footers are for actions. */
  footerPlacement?: 'floating' | 'inline';
  /** `false` hides the close and ignores Escape and the scrim (while saving). */
  closable?: boolean;
  /** `false` keeps it open on a press outside (a form with unsaved input). */
  closeOnScrim?: boolean;
  loading?: boolean;
  skeleton?: ReactNode;
  /** Draw it inside this box instead of over the screen. */
  container?: HTMLElement | null;
  /** Force a device's form (previews). Default `auto`. */
  layout?: 'auto' | ScreenLayout;
  /** Keep an editor's nested surfaces dark without changing the page theme. */
  contentTheme?: 'inherit' | 'dark';
  /** Body padding, px. 0 for content that runs edge to edge. Default 12. */
  bodyPadding?: number;
  /** The card (or any element) it grows out of and shrinks back into: Expand, in every form. */
  origin?: () => HTMLElement | null;
  onExitComplete?: () => void;
  children: ReactNode;
}

export function Panel({
  open,
  onClose,
  title,
  subtitle,
  count,
  icon,
  iconBg: ownIconBg,
  iconColor,
  form = 'dialog',
  phoneForm = 'bottom-sheet',
  tabletForm,
  anchor,
  align = 'end',
  size = 'md',
  headerActions,
  footer,
  footerPlacement = 'floating',
  closable = true,
  closeOnScrim = true,
  loading,
  skeleton,
  container,
  layout: layoutProp = 'auto',
  contentTheme = 'inherit',
  bodyPadding = 12,
  origin,
  onExitComplete,
  children,
}: PanelProps) {
  if (iconColor !== undefined) deprecated('Panel', 'iconColor', 'iconBg');
  const iconBg = ownIconBg ?? iconColor;
  const screen = useAppLayout();
  const layout = layoutProp === 'auto' ? screen : layoutProp;
  const phone = layout === 'phone';
  const titleId = useId();
  const compactForm = phone ? phoneForm : layout === 'tablet' ? tabletForm : undefined;
  const resolved: PanelForm | 'bottom-sheet' = compactForm ?? ((form === 'anchored' && !anchor) || (form === 'column' && !container) ? 'dialog' : form);
  const placement: Placement =
    resolved === 'column' ? { kind: 'column' }
      : resolved === 'bottom-sheet'
      ? { kind: 'bottom' }
      : resolved === 'sheet'
        ? { kind: 'right', width: SHEET_WIDTH[size] }
        : resolved === 'anchored'
          ? { kind: 'anchored', anchor: anchor!, width: Math.min(WIDTH[size], 480), align }
          : { kind: 'center' };
  return (
    <Layer
      open={open}
      onClose={onClose}
      closable={closable}
      closeOnScrim={closeOnScrim}
      placement={placement}
      container={container}
      role="dialog"
      labelledBy={titleId}
      aiLabel={typeof title === 'string' ? title : undefined}
      dim={resolved !== 'anchored' && resolved !== 'column'}
      onExitComplete={onExitComplete}
      dataComponent="Panel"
      contentTheme={contentTheme}
      origin={origin}
      returnTo={anchor}
      frameClassName={cn(PANEL_FRAME, 'gap-1', resolved === 'dialog' && !phone && 'max-h-[min(820px,calc(100%-96px))]')}
      frameStyle={resolved === 'dialog' ? { maxWidth: WIDTH[size] } : undefined}
    >
      {({ dragHandle }) => (
        <AppLayoutContext.Provider value={layout}>
          {resolved === 'bottom-sheet' && (
            // The grip: drag the sheet down to close it.
            <div onPointerDown={dragHandle} className="flex shrink-0 cursor-grab touch-none justify-center pb-0.5 pt-1 active:cursor-grabbing">
              <span aria-hidden className="h-1 w-10 rounded-full bg-text-quaternary/60" />
            </div>
          )}
          <div onPointerDown={dragHandle} className={cn('flex shrink-0 items-center gap-2 p-1', resolved === 'bottom-sheet' && 'touch-none')}>
            <span id={titleId} className="contents">
              <TitleIsland icon={icon} iconBg={iconBg} title={title} subtitle={subtitle} count={count} fluid className="min-w-0 max-w-full shrink" />
            </span>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {headerActions && <Island size="auto">{headerActions}</Island>}
              {closable && (
                <Island size="auto">
                  <Button intent="white" shape="pill" size="sm" icon={CloseGlyph} iconSize={14} aria-label="Close" ai={{ label: 'Close', effect: 'view' }} onClick={onClose} />
                </Island>
              )}
            </div>
          </div>
          <PanelBody footer={footer} footerPlacement={footerPlacement} padding={bodyPadding} loading={loading} skeleton={skeleton}>
            {children}
          </PanelBody>
        </AppLayoutContext.Provider>
      )}
    </Layer>
  );
}

/** The opaque body card: content that scrolls, and a footer island it always clears (measured). */
function PanelBody({ footer, footerPlacement, padding, loading, skeleton, children }: { footer?: ReactNode; footerPlacement: 'floating' | 'inline'; padding: number; loading?: boolean; skeleton?: ReactNode; children: ReactNode }) {
  const foot = useFooterClearance();
  const clearance = footer && footerPlacement === 'floating' ? foot.clearance : 0;
  return (
    <div className={cn(PANEL_BODY, 'ds-overlay-body')}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ padding, paddingBottom: padding + clearance }}>
        {/* Content that arrives later (data, a skeleton turning into rows) grows the dialog smoothly,
            and a centred dialog glides to its new centre with it instead of jumping. */}
        <AutoHeight>
          <Loadable loading={!!loading} skeleton={skeleton}>
            <div data-expand-content="" className="flex flex-col gap-3">{children}</div>
          </Loadable>
        </AutoHeight>
      </div>
      {footer && (footerPlacement === 'inline' ? <div data-panel-footer="" className="shrink-0 p-3">{footer}</div> : <FooterBand onHeight={foot.onHeight} surface="none">{footer}</FooterBand>)}
    </div>
  );
}

/* ─────────────────────────────── Confirm ─────────────────────────────── */

export interface ConfirmProps {
  open: boolean;
  onClose: () => void;
  /** A question that names the decision ("Delete this campaign?"). */
  title: ReactNode;
  /** The consequence, in a sentence or two. */
  description?: ReactNode;
  /** Repeats the verb of the title ("Delete campaign"). */
  confirmLabel: string;
  onConfirm: () => void;
  cancelLabel?: string;
  /** `danger` (default): the red action. `default`: the primary indigo. */
  tone?: 'danger' | 'default';
  icon?: ReactNode;
  /** The words to type before the action unlocks (the thing's name), for the catastrophic class. */
  confirmPhrase?: string;
  busy?: boolean;
  /** Why the last attempt failed; shown above the actions. */
  error?: ReactNode;
  /** The control that asked: the tray opens there on desktop and tablet (else centred). */
  anchor?: () => HTMLElement | null;
  /** Grow out of this element (the button that asked) instead of fading in. */
  origin?: () => HTMLElement | null;
  container?: HTMLElement | null;
  layout?: 'auto' | ScreenLayout;
}

export function Confirm({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  onConfirm,
  cancelLabel = 'Cancel',
  tone = 'danger',
  icon,
  confirmPhrase,
  busy = false,
  error,
  anchor,
  origin,
  container,
  layout: layoutProp = 'auto',
}: ConfirmProps) {
  const screen = useAppLayout();
  const layout = layoutProp === 'auto' ? screen : layoutProp;
  const anchored = !!anchor && layout !== 'phone';
  const titleId = useId();
  const descId = useId();
  const [typed, setTyped] = useState('');
  useLayoutEffect(() => {
    if (open) setTyped('');
  }, [open]);
  const locked = !!confirmPhrase && typed.trim().toLowerCase() !== confirmPhrase.trim().toLowerCase();
  return (
    <Layer
      open={open}
      onClose={onClose}
      closable={!busy}
      closeOnScrim
      placement={anchored ? { kind: 'anchored', anchor: anchor!, width: 360, align: 'end' } : { kind: 'center' }}
      container={container}
      role="alertdialog"
      labelledBy={titleId}
      describedBy={description ? descId : undefined}
      aiLabel={typeof title === 'string' ? title : undefined}
      dim={!anchored}
      dataComponent="Confirm"
      origin={origin}
      returnTo={anchor}
      frameClassName={PANEL_FRAME}
      frameStyle={anchored ? undefined : { maxWidth: 420 }}
    >
      {() => (
        <div className={cn(PANEL_BODY, 'gap-3 p-3')}>
          <div className="flex flex-col gap-3 p-4">
            {icon && (
              <TitleDisc icon={icon} className="size-10" iconBg={tone === 'danger' ? 'bg-red-fill-quaternary' : 'bg-primary-fill-quaternary'} iconFg={tone === 'danger' ? 'text-red-shades-base' : 'text-primary-shades-base'} />
            )}
            <h2 id={titleId} className="ds-text-p-lg font-semibold text-text-primary">
              {title}
            </h2>
            {description && (
              <p id={descId} className="ds-text-p-sm text-text-secondary">
                {description}
              </p>
            )}
            {confirmPhrase && (
              <Input
                label={`Type “${confirmPhrase}” to confirm`}
                value={typed}
                onChange={event => setTyped(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                ai={false}
              />
            )}
          </div>
          {error && (
            <p role="alert" className="ds-text-p-sm px-2 text-[var(--ds-text-error-tertiary)]">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 px-1 pb-1">
            <Button intent="white" shape="pill" onClick={onClose} disabled={busy} ai={{ label: cancelLabel, effect: 'view' }}>
              {cancelLabel}
            </Button>
            <Button intent={tone === 'danger' ? 'destructive' : 'filledPrimary'} shape="pill" onClick={onConfirm} loading={busy} disabled={locked} ai={{ label: confirmLabel, invoke: false }}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      )}
    </Layer>
  );
}
