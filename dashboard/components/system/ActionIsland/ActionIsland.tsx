'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'framer-motion';
import type { Variants } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleExclamation, faClockRotateLeft } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Island } from '../Layer/Layer';
import { EASE_IN, Presence, SPRING } from '../motion';

/*
  ActionIsland: the island that holds what a panel or a page can do right now (Save / Discard,
  Publish, Cancel sync, "Reject 3 suggestions?"). It is the toolbar islands' model applied to a foot:
  named for its job, a few typed props, and it renders nothing when there is nothing to do.

    variant="panel" (default)  a band over the bottom of its panel; the island rises into place from
                               below the panel's edge on the lively spring and drops away when done.
                               Buttons are lg (48px) pills. Inside an AppPanel / Unfold, hand the
                               panel `useIslandSlot().slot` and the body renders its island there
                               (`host`): the panel shell measures it and clears it (PanelActionSpace).
    variant="bar"              the compact save bar: floats at the foot of its positioned parent,
                               above a phone's bottom bar (`--app-bottom-bar`), pops in. sm buttons.

  Presets: SaveDiscard (label, Discard, Save, saving / failed / restored states).
  Reduced motion: it fades. Focus left on one of its buttons as it goes is handed to the dialog
  around it, so it is never lost.
*/

/** It starts from below the panel's clip (its own height and a little more), a touch small. */
const TRAVEL = '140%';
/** The island's own timing (unchanged from the layers ActionIsland it replaces). */
const ISLAND_MOTION = {
  out: { duration: 0.16, ease: EASE_IN },
  bandIn: { duration: 0.2, ease: [0, 0, 0.2, 1] as [number, number, number, number] },
  fade: { duration: 0.15 },
} as const;

const BAND: Variants = {
  hidden: { opacity: 0 },
  shown: { opacity: 1, transition: ISLAND_MOTION.bandIn },
  gone: { opacity: 0, transition: ISLAND_MOTION.out },
};
const RISE: Variants = {
  hidden: { y: TRAVEL, scale: 0.96 },
  shown: { y: 0, scale: 1, transition: SPRING.bouncy },
  gone: { y: TRAVEL, scale: 0.96, transition: ISLAND_MOTION.out },
};
const FADE: Variants = {
  hidden: { opacity: 0 },
  shown: { opacity: 1, transition: ISLAND_MOTION.fade },
  gone: { opacity: 0, transition: ISLAND_MOTION.fade },
};
const STILL: Variants = { hidden: {}, shown: {}, gone: {} };

export type ActionIslandVariant = 'panel' | 'bar';

export interface ActionIslandProps {
  /** Whether there is something to do (unsaved changes, a pending decision). */
  shown: boolean;
  /** The group's accessible name ("Changes"). */
  label: string;
  /** Work in progress (saving, syncing): keeps the island shown and marks it busy. */
  busy?: boolean;
  /** `panel` (default): the foot of a panel, lg buttons. `bar`: the compact save bar, sm buttons. */
  variant?: ActionIslandVariant;
  /** `bar` only. `float` (default): absolute at the foot of its positioned parent. `inline`: in the flow. */
  position?: 'float' | 'inline';
  /** `bar` only: the island's live role (`alert` while a save failed). Default `status`. */
  role?: 'status' | 'alert' | 'group';
  /**
   * The panel's island slot (`useIslandSlot().host`): the island renders there, on the panel's
   * bottom edge, while its state stays with the body that owns it. Left out: in place.
   */
  host?: HTMLElement | null;
  /**
   * `panel` only. `false` leaves the glass to the content: for an island whose faces swap in place,
   * each face draws its own so the two crossfade instead of one island jumping between sizes.
   */
  halo?: boolean;
  /** Layout only (placement in a flex row); looks come from `variant`. */
  className?: string;
  children: ReactNode;
}

/** The island at the foot of a panel or page holding what can be done now. Renders nothing while `shown` (and `busy`) are false. */
export function ActionIsland({ host, ...props }: ActionIslandProps) {
  const island = props.variant === 'bar' ? <BarIsland {...props} /> : <PanelIsland {...props} />;
  if (host === undefined) return island;
  return host ? createPortal(island, host) : null;
}

function PanelIsland({ shown, label, busy = false, halo = true, className, children }: ActionIslandProps) {
  const reduced = useReducedMotion() ?? false;
  const island = useRef<HTMLDivElement>(null);
  const visible = shown || busy;
  useLayoutEffect(() => {
    if (visible) return;
    const node = island.current;
    const active = document.activeElement;
    if (!node || !(active instanceof HTMLElement) || !node.contains(active)) return;
    node.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
  }, [visible]);
  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="action-island"
          data-layer="action-footer"
          data-ds-component="ActionIsland"
          data-variant="panel"
          variants={reduced ? FADE : BAND}
          initial="hidden"
          animate="shown"
          exit="gone"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center rounded-b-[inherit] px-4 pb-4 pt-2"
        >
          <IslandBody ref={island} label={label} busy={busy} halo={halo} reduced={reduced} className={className}>
            {children}
          </IslandBody>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Out of reach from its first frame of leaving, so a press only ever lands on an island that stays. */
function IslandBody({ label, busy, halo, reduced, className, children, ref }: { label: string; busy: boolean; halo: boolean; reduced: boolean; className?: string; children: ReactNode; ref?: Ref<HTMLDivElement> }) {
  const present = useIsPresent();
  return (
    <motion.div
      ref={ref}
      role="group"
      aria-label={label}
      aria-busy={busy || undefined}
      data-layer="action-island"
      variants={reduced ? STILL : RISE}
      inert={!present || undefined}
      className={cn('pointer-events-auto relative', className)}
    >
      {halo ? (
        <Island size="auto" pad="md" gap="md" justify="center">
          {children}
        </Island>
      ) : (
        children
      )}
    </motion.div>
  );
}

function BarIsland({ shown, label, busy = false, position = 'float', role = 'status', className, children }: ActionIslandProps) {
  return (
    <Presence
      show={shown || busy}
      preset="pop"
      side="bottom"
      data-ds-component="ActionIsland"
      data-variant="bar"
      className={cn(
        'pointer-events-none z-20 flex justify-center',
        position === 'float' && 'absolute inset-x-0 bottom-[calc(12px+var(--app-bottom-bar,0px))] px-3',
        className
      )}
    >
      <Island role={role} aria-label={role === 'group' ? label : undefined} aria-busy={busy || undefined} size="auto" pad="text" gap="md" className="pointer-events-auto min-w-0 max-w-full">
        {children}
      </Island>
    </Presence>
  );
}

/** The island's own words: its state ("Syncing…", "Reject 3 suggestions?"). `alert` when it reports a failure. */
export function IslandLabel({ children, alert = false }: { children: ReactNode; alert?: boolean }) {
  return (
    <span
      role={alert ? 'alert' : 'status'}
      data-ds-component="IslandLabel"
      className="ds-p-xs-medium max-w-60 truncate px-2 text-text-secondary"
      title={typeof children === 'string' ? children : undefined}
    >
      {children}
    </span>
  );
}

ActionIsland.Label = IslandLabel;

/* ─────────────────────────── The panel-edge slot ─────────────────────────── */

/**
 * Where a panel body's island goes: hand `slot` to the panel (AppPanel / Unfold `island`), and pass
 * `host` to the body's ActionIsland (or wrap it in IslandPortal). The island then sits on the panel's
 * bottom edge, measured and cleared by the panel shell, while its state stays with the body.
 */
export function useIslandSlot() {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const slot = <div ref={setHost} data-island-slot="" className="contents" />;
  return { slot, host };
}

/** Renders its children into a panel's island slot (from useIslandSlot); nothing until the slot mounts. */
export function IslandPortal({ host, children }: { host: HTMLElement | null; children: ReactNode }) {
  return host ? createPortal(children, host) : null;
}

/* ─────────────────────────── Preset: SaveDiscard ─────────────────────────── */

export interface SaveDiscardProps {
  /** Unsaved changes: a count ("3 unsaved changes") or `true`. 0 / false (and not saving, no error) hides it. */
  changes: number | boolean;
  onSave: () => void;
  onDiscard: () => void;
  saving?: boolean;
  /** Why the last save failed: shown as the label (an alert); Save reads "Try again". */
  error?: ReactNode;
  /** A draft from an earlier visit was put back: say so, with Discard to drop it. */
  restored?: boolean;
  /** Says what's unsaved in words when that's clearer than a count ("Theme changed"). */
  message?: ReactNode;
  /** Default `Save` (bar) / `Save changes` (panel). */
  saveLabel?: string;
  /** Default `Discard`. */
  discardLabel?: string;
  /** Save can't run yet (a required field is empty). */
  saveDisabled?: boolean;
  /**
   * Why Save can't run (added for the Campaigns rebuild, 2026-12-02): with `saveDisabled`, it takes the
   * label's place ("Give the campaign a name.") and is Save's tooltip, so a disabled Save always says why.
   */
  saveDisabledReason?: string;
  /** The group's accessible name. Default `Changes`. */
  label?: string;
  variant?: ActionIslandVariant;
  /** `bar` only (see ActionIsland). */
  position?: 'float' | 'inline';
  /** The panel's island slot (see ActionIsland `host`). */
  host?: HTMLElement | null;
  className?: string;
}

const countText = (changes: number | boolean, short: boolean) =>
  typeof changes === 'number' ? (
    <>
      {changes} {short ? <span className="max-[440px]:hidden">unsaved </span> : 'unsaved '}
      {changes === 1 ? 'change' : 'changes'}
    </>
  ) : (
    'Unsaved changes'
  );

/** The Save / Discard island: label, Discard, Save, and its saving, failed and restored states. */
export function SaveDiscard({
  changes,
  onSave,
  onDiscard,
  saving = false,
  error,
  restored = false,
  message,
  saveLabel,
  discardLabel = 'Discard',
  saveDisabled = false,
  saveDisabledReason,
  label = 'Changes',
  variant = 'panel',
  position,
  host,
  className,
}: SaveDiscardProps) {
  const dirty = typeof changes === 'number' ? changes > 0 : changes;
  const shown = dirty || !!error;
  const bar = variant === 'bar';
  const save = saveLabel ?? (bar ? 'Save' : 'Save changes');
  const why = saveDisabled && !saving ? saveDisabledReason : undefined;
  const text = error ? error : why ? why : restored ? 'Restored your unsaved changes' : message ?? countText(changes, bar);

  if (bar)
    return (
      <ActionIsland variant="bar" shown={shown} busy={saving} label={label} role={error ? 'alert' : 'status'} position={position} host={host} className={className}>
        {restored && !error && <FontAwesomeIcon icon={faClockRotateLeft} aria-hidden className="size-3.5 shrink-0 text-text-tertiary" />}
        {error && <FontAwesomeIcon icon={faCircleExclamation} aria-hidden className="size-3.5 shrink-0 text-[var(--ds-text-error-tertiary)]" />}
        <span className={cn('ds-text-p-sm min-w-0 truncate font-medium', error ? 'text-[var(--ds-text-error-tertiary)]' : 'text-text-primary')}>{text}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button intent="white" shape="pill" size="sm" disabled={saving} ai={{ label: 'Discard changes', effect: 'view' }} onClick={onDiscard}>
            {discardLabel}
          </Button>
          <Button shape="pill" size="sm" loading={saving} disabled={saveDisabled} title={why} ai={{ label: save, invoke: false }} onClick={onSave}>
            {error ? 'Try again' : save}
          </Button>
        </div>
      </ActionIsland>
    );

  return (
    <ActionIsland shown={shown} busy={saving} label={label} host={host} className={className}>
      <IslandLabel alert={!!error}>{text}</IslandLabel>
      <Button intent="white" shape="pill" size="lg" iconSize={20} disabled={saving} ai={{ label: 'Discard changes', effect: 'view' }} onClick={onDiscard}>
        {discardLabel}
      </Button>
      <Button intent="filledPrimary" shape="pill" size="lg" iconSize={20} disabled={saving || saveDisabled} title={why} ai={{ label: save, effect: 'update' }} onClick={onSave}>
        {saving ? 'Saving…' : error ? 'Try again' : save}
      </Button>
    </ActionIsland>
  );
}
