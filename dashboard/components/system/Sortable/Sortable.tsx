'use client';

import '../tokens/tokens.css';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { Reorder, useDragControls, useReducedMotion } from 'framer-motion';
import type { PanInfo } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { affordance, numberValue, readIntArg, useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef } from '@/components/ui/aiPrimitiveProps';
import { useAiButton } from '@/components/ui/aiShell';
import { SPRING } from '../motion';

/**
 * A drag-to-reorder list (framer-motion `Reorder`), same API as ui-v2 Sortable:
 *
 *   <SortableList values onReorder>   the group; layout (flex, gap) is the caller's className.
 *   <SortableItem value onDragEnd>    one row; its render prop hands an activator whose `start`
 *                                     begins a drag from whatever node the caller wires it to.
 *   <SortableHandle activator />      the system grip for that node (optional).
 *
 * Keyboard: Alt+ArrowUp / Alt+ArrowDown on anything focused inside a row moves the row one place
 * (Alt+Home / Alt+End to the ends), announced in a live region. A keyboard move ends the way a drop
 * does, with `onDragEnd`, so callers that commit an order on release commit it here too.
 *
 * Cross-list moves stay the caller's (which list the pointer is over depends on layout); `onDragEnd`
 * hands over framer-motion's PanInfo for that.
 */

export interface SortableActivator {
  start: (event: PointerEvent) => void;
}

interface ListContext {
  values: readonly unknown[];
  onReorder: (next: unknown[]) => void;
  announce: (message: string) => void;
}

const SortableContext = createContext<ListContext | null>(null);

export interface SortableListProps<T> {
  values: T[];
  onReorder: (newOrder: T[]) => void;
  className?: string;
  children: ReactNode;
  /**
   * Inside an `AiRegion` (`@/lib/ai`) the list registers with how many items it holds and an
   * `invoke move {from, to}` (1-based positions) that reorders through `onReorder`, exactly as a
   * drag does (effect `update` unless declared). Needs `ai.label`.
   */
  ai?: AiHint;
}

function moved<T>(values: readonly T[], from: number, to: number): T[] {
  const next = [...values];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function SortableList<T>({ values, onReorder, className, children, ai }: SortableListProps<T>) {
  const [message, setMessage] = useState('');
  const aiBinding = useAiPrimitive<HTMLDivElement>(
    {
      primitive: 'container',
      type: 'sortable-list',
      state: { items: numberValue(values.length) },
      affordances:
        values.length > 1
          ? [
              affordance({
                name: 'move',
                kind: 'invoke',
                effect: (ai && ai.effect) || 'update',
                description: (ai && ai.description) || 'Move an item to another position',
                params: {
                  type: 'object',
                  properties: {
                    from: { type: 'integer', minimum: 1, maximum: values.length },
                    to: { type: 'integer', minimum: 1, maximum: values.length },
                  },
                  required: ['from', 'to'],
                },
              }),
            ]
          : [],
      onInvoke: (name, args) => {
        if (name !== 'move') return;
        const from = readIntArg(args, 'from', 0) - 1;
        const to = readIntArg(args, 'to', 0) - 1;
        if (from < 0 || to < 0 || from >= values.length || to >= values.length || from === to) return;
        onReorder(moved(values, from, to));
      },
    },
    ai
  );
  const ctx: ListContext = {
    values,
    onReorder: next => onReorder(next as T[]),
    announce: setMessage,
  };
  return (
    <SortableContext.Provider value={ctx}>
      <Reorder.Group
        ref={aiRef(aiBinding)}
        {...aiAnchor(aiBinding.props)}
        as="div"
        axis="y"
        values={values}
        onReorder={onReorder}
        data-ds-component="SortableList"
        className={className}
      >
        {children}
      </Reorder.Group>
      <span role="status" aria-live="polite" className="sr-only">
        {message}
      </span>
    </SortableContext.Provider>
  );
}

export interface SortableItemProps<T> {
  value: T;
  onDragEnd?: (info: PanInfo) => void;
  className?: string;
  children: (activator: SortableActivator) => ReactNode;
}

/** The release: no inertia coast, a quick settle into the slot. */
const DROP = { power: 0, timeConstant: 80 } as const;

const isTextEntry = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type)));

export function SortableItem<T>({ value, onDragEnd, className, children }: SortableItemProps<T>) {
  const list = useContext(SortableContext);
  const reduced = useReducedMotion() ?? false;
  const controls = useDragControls();
  const [isDragging, setIsDragging] = useState(false);
  const itemRef = useRef<HTMLDivElement>(null);
  // A drag that starts on a button ends with the browser clicking that button (the item follows the
  // pointer, so the release lands where the press did). Raised only once a drag has really begun,
  // lowered on the next tick in case no click follows, so plain clicks are untouched.
  const draggedRef = useRef(false);
  // The keyboard path ends with onDragEnd one frame later, after the caller has re-rendered with
  // the new order: the latest callback is the one that sees it.
  const onDragEndRef = useRef(onDragEnd);
  useEffect(() => {
    onDragEndRef.current = onDragEnd;
  });

  const keyboardMove = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!list || !event.altKey || event.defaultPrevented || isTextEntry(event.target)) return;
    const from = list.values.indexOf(value);
    if (from < 0) return;
    const last = list.values.length - 1;
    const to =
      event.key === 'ArrowUp' ? from - 1 : event.key === 'ArrowDown' ? from + 1 : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (to === null) return;
    // Handled by the innermost row only (a field inside a group must not move the group too).
    event.preventDefault();
    event.stopPropagation();
    if (to < 0 || to > last || to === from) return;
    const focused = document.activeElement as HTMLElement | null;
    list.onReorder(moved(list.values, from, to));
    list.announce(`Moved to position ${to + 1} of ${last + 1}`);
    requestAnimationFrame(() => {
      // Reorder.Group re-keys nothing, so focus normally survives; restore it if the move dropped it.
      if (focused && document.activeElement !== focused && focused.isConnected) focused.focus();
      const el = itemRef.current;
      if (!el || !onDragEndRef.current) return;
      const r = el.getBoundingClientRect();
      const point = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      onDragEndRef.current({ point, delta: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } });
    });
  };

  return (
    <Reorder.Item
      ref={itemRef}
      as="div"
      value={value}
      data-ds-component="SortableItem"
      data-dragging={isDragging || undefined}
      className={cn('relative', isDragging && 'z-10', className)}
      // New rows (a group deleted, a row dropped in from another list) fade in rather than pop.
      // The same channel lifts the dragged row, so the two never fight.
      initial={{ opacity: 0 }}
      animate={
        isDragging
          ? { opacity: 0.92, scale: reduced ? 1 : 1.015, filter: 'drop-shadow(0 10px 24px rgba(0,0,0,0.14))' }
          : { opacity: 1, scale: 1, filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))' }
      }
      dragListener={false}
      dragControls={controls}
      onKeyDown={keyboardMove}
      onDragStart={() => {
        draggedRef.current = true;
        setIsDragging(true);
      }}
      onDragEnd={(_event, info) => {
        setIsDragging(false);
        setTimeout(() => {
          draggedRef.current = false;
        }, 0);
        onDragEnd?.(info);
      }}
      onClickCapture={event => {
        if (!draggedRef.current) return;
        draggedRef.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      // Position only, never size: a size transition squishes siblings while a row is added.
      layout="position"
      transition={reduced ? { duration: 0.12 } : { layout: SPRING.snappy, default: SPRING.snappy, opacity: { duration: 0.16 } }}
      dragTransition={DROP}
    >
      {children({ start: event => controls.start(event) })}
    </Reorder.Item>
  );
}

export interface SortableHandleProps {
  activator: SortableActivator;
  /** Names the handle (tooltip and screen readers). */
  label?: string;
  /** 24px (default, the dashboard's grip) or 32px. */
  size?: 'sm' | 'md';
  className?: string;
  /**
   * The grip is a drag affordance; the list's own `move` is how Assistant reorders, so the handle stays
   * out of Assistant's map unless a hint is given.
   */
  ai?: AiHint;
}

const GRIP = (
  <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden className="size-3.5">
    {[3, 8, 13].map(y => (
      <g key={y}>
        <circle cx="5.5" cy={y} r="1.3" />
        <circle cx="10.5" cy={y} r="1.3" />
      </g>
    ))}
  </svg>
);

/**
 * The system drag grip: press to drag, focus + Alt+Arrow to move by keyboard. `touch-none` keeps a
 * touch drag from scrolling the page instead.
 */
export function SortableHandle({ activator, label = 'Drag to reorder', size = 'sm', className, ai = false }: SortableHandleProps) {
  const binding = useAiButton<HTMLButtonElement>({ ai, ariaLabel: label });
  return (
    <button
      type="button"
      ref={binding.ref}
      {...binding.props}
      title={`${label} (Alt+Arrow keys)`}
      aria-label={label}
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
      onPointerDown={activator.start}
      data-ai-skip={ai === false ? 'drag handle; the list reorders through its move action' : undefined}
      className={cn(
        'flex shrink-0 cursor-grab touch-none items-center justify-center rounded-[var(--ds-radius-xs)] text-text-tertiary outline-none',
        'transition-[color,background-color,box-shadow] duration-150 hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-text-primary',
        'active:cursor-grabbing focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]',
        size === 'sm' ? 'size-6' : 'size-8',
        className
      )}
    >
      {GRIP}
    </button>
  );
}

export type { PanInfo };
