'use client';

import '../tokens/tokens.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { applyEdit, applyListShorthand, listEditOnEnter } from '@/lib/utils/plainTextLists';
import { affordance, booleanValue, fillAffordance, readStringArg, textValue, useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, sealedHint, useFieldSealed, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { Collapse, DURATION, Presence } from '../motion';
import { deprecated } from '../vocabulary';

/**
 * Size a textarea to exactly what is written in it (`rows` is only a minimum and scrolls long text).
 * `scrollHeight` excludes the border on a border-box element, so it is added back.
 */
export function autoSizeTextarea(el: HTMLTextAreaElement | null): void {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
}

export interface InlineEditProps {
  /** What the text says now. The field opens on it and a commit is compared against it. */
  value: string;
  /** The new text, trimmed. Only called when it differs from `value`. */
  onCommit: (next: string) => void;
  /** The field's accessible name (never shown). The read state is named by its own text. */
  'aria-label'?: string;
  /** @deprecated Use `aria-label`: the name is not shown. */
  label?: string;
  /** An auto-growing textarea: Ctrl/Cmd+Enter or leaving it saves; a plain Enter is a new line. */
  multiline?: boolean;
  /**
   * A blank value is refused. A deliberate save (Enter) of a blank field keeps it open, marks it
   * invalid and shows `requiredMessage`; walking away from a blank field puts the old text back.
   */
  required?: boolean;
  requiredMessage?: string;
  maxLength?: number;
  placeholder?: string;
  /** The read state's text when `value` is empty. */
  emptyText?: string;
  /** The read state's tooltip. */
  readTitle?: string;
  /** Typography for the read state. */
  readClassName?: string;
  /** Typography for the open field (match `readClassName` so the text does not move). */
  fieldClassName?: string;
  /** Wraps the read state in a heading, for text that titles what it sits on. */
  heading?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  headingClassName?: string;
  /** Bullets, boxes and numbering typed as plain characters (`lib/utils/plainTextLists`). */
  listShorthand?: boolean;
  /** Controlled open state; every open and close is reported through `onEditingChange`. */
  editing?: boolean;
  onEditingChange?: (editing: boolean) => void;
  /** `field` (default): the box with its edge and hover cue. `bare`: no field chrome in any state (text that edits in place). */
  variant?: 'field' | 'bare';
  /** @deprecated Use `variant="bare"`. */
  bare?: boolean;
  /** The host is saving the last commit: a spinner shows at the end of the box. */
  saving?: boolean;
  /** A save the host could not make: red edge and this line under the text, until it is cleared. */
  error?: ReactNode;
  disabled?: boolean;
  /** Classes for the outer column (box + message line). */
  className?: string;
  /**
   * Reading: its text, and `invoke edit` / fill that open the field (typed text is saved at once).
   * Open: a fill and `invoke save`. Secret-looking or `sensitive` text is sealed.
   */
  ai?: AiHint;
}

/**
 * Text that becomes a field when clicked and goes back to text when saved or abandoned.
 *
 * The read state and the field live in one box (same padding, same 1px edge, same width), stacked
 * in one grid cell: switching crossfades the two while the box's edge and recess transition, so
 * nothing moves and nothing snaps. Enter (Ctrl/Cmd+Enter when multiline) or leaving saves; Escape
 * puts the old text back.
 */
export function InlineEdit({
  value,
  onCommit,
  'aria-label': ariaLabel,
  label: labelProp,
  multiline = false,
  required = false,
  requiredMessage,
  maxLength,
  placeholder,
  emptyText,
  readTitle,
  readClassName,
  fieldClassName,
  heading,
  headingClassName,
  listShorthand = false,
  editing,
  onEditingChange,
  variant,
  bare: bareProp,
  saving = false,
  error,
  disabled = false,
  className,
  ai,
}: InlineEditProps) {
  if (labelProp !== undefined) deprecated('InlineEdit', 'label', 'aria-label');
  if (bareProp !== undefined) deprecated('InlineEdit', 'bare', 'variant="bare"');
  const label = ariaLabel ?? labelProp ?? '';
  const bare = variant ? variant === 'bare' : !!bareProp;
  const reduced = useReducedMotion() ?? false;
  const [ownEditing, setOwnEditing] = useState(false);
  const open = (editing ?? ownEditing) && !disabled;
  // Read in callbacks of the layer that is fading out, which still carries its last props.
  const openRef = useRef(open);
  openRef.current = open;
  const setOpen = (next: boolean) => {
    if (editing === undefined) setOwnEditing(next);
    onEditingChange?.(next);
  };

  const [draft, setDraft] = useState(value);
  // A deliberate save of an emptied required field: refused out loud, the field stays open.
  const [invalid, setInvalid] = useState(false);
  // Escape unmounts the field and some browsers still fire its blur on the way out, which would
  // commit the edit just abandoned. The flag makes that blur a no-op.
  const abandonedRef = useRef(false);
  // A keyboard save or cancel hands focus back to the text, not to the page.
  const refocusRef = useRef(false);

  // Seeded during render, not in an effect, so a host-opened field is filled in its first frame.
  const [seeded, setSeeded] = useState(false);
  // Text Assistant asked to type as it opened the field: seeds the draft in place of the saved text, once.
  const [typedOnOpen, setTypedOnOpen] = useState<string | null>(null);
  if (open !== seeded) {
    setSeeded(open);
    if (open) {
      setDraft(typedOnOpen ?? value);
      setTypedOnOpen(null);
      setInvalid(false);
    }
  }

  // A host that keeps one field open at a time closes this one by opening another, with no blur.
  // That close saves the draft just as walking away does, but only onto the text it was opened on.
  const handledRef = useRef(false);
  // Text saved while the field stayed open (Assistant's fill), so the close or blur after it does not save it twice.
  const savedOpenRef = useRef<{ over: string; text: string } | null>(null);
  const alreadySaved = (next: string) =>
    savedOpenRef.current !== null && savedOpenRef.current.over === value && savedOpenRef.current.text === next;
  const wasOpenRef = useRef(open);
  const openedOnRef = useRef(value);
  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = open;
    if (open && !wasOpen) {
      handledRef.current = false;
      abandonedRef.current = false;
      openedOnRef.current = value;
      savedOpenRef.current = null;
      return;
    }
    if (open || !wasOpen || handledRef.current || abandonedRef.current) return;
    handledRef.current = true;
    if (value !== openedOnRef.current) return;
    const next = draft.trim();
    if (next && next !== value && !alreadySaved(next)) onCommit(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, draft, value, onCommit]);

  const openField = (typed?: string) => {
    if (disabled) return;
    abandonedRef.current = false;
    if (typed !== undefined) setTypedOnOpen(maxLength ? typed.slice(0, maxLength) : typed);
    setOpen(true);
  };
  const abandon = () => {
    refocusRef.current = true;
    abandonedRef.current = true;
    handledRef.current = true;
    setInvalid(false);
    setOpen(false);
  };
  /** `explicit`: Enter, rather than the blur of walking away (which puts a blank required field back). */
  const commit = (explicit = false) => {
    // The closed field stays mounted while it fades out, and loses focus then: that blur is not a save.
    if (abandonedRef.current || !openRef.current) return;
    const next = draft.trim();
    if (!next && required) {
      if (explicit) {
        refocusRef.current = false;
        setInvalid(true);
        return;
      }
      handledRef.current = true;
      setInvalid(false);
      setOpen(false);
      return;
    }
    handledRef.current = true;
    setInvalid(false);
    setOpen(false);
    if (next !== value && !alreadySaved(next)) onCommit(next);
  };

  // A value set on the open field programmatically (Assistant's fill fires input and change) is saved on
  // the native change; typing fires change only as the field is left, which the blur then skips.
  const onNativeChangeRef = useRef<(el: HTMLInputElement | HTMLTextAreaElement) => void>(() => {});
  onNativeChangeRef.current = el => {
    if (abandonedRef.current || handledRef.current) return;
    const next = (maxLength ? el.value.slice(0, maxLength) : el.value).trim();
    if (!next || next === value || alreadySaved(next)) return;
    savedOpenRef.current = { over: value, text: next };
    onCommit(next);
  };
  const nativeChangeRef = useCallback((el: HTMLInputElement | HTMLTextAreaElement | null) => {
    if (!el) return;
    const onChange = () => onNativeChangeRef.current(el);
    el.addEventListener('change', onChange);
    return () => el.removeEventListener('change', onChange);
  }, []);

  // One registration across both states (a stable id): the read button while reading, the field while open.
  const sealed = useFieldSealed(ai, { label, placeholder });
  const aiBinding = useAiPrimitive<HTMLElement>(
    open
      ? {
          primitive: 'editable',
          type: 'inline-editable-text',
          label,
          placeholder,
          filled: draft !== '',
          // Typed text is a draft until saved; never the typed text itself, only whether it differs.
          state: {
            saved: booleanValue(draft.trim() === value.trim()),
            draft: booleanValue(true),
            dirty: booleanValue(draft.trim() !== value.trim()),
            ...(value ? { saved_value: textValue(value.slice(0, 240)) } : {}),
          },
          onSave: () => commit(true),
        }
      : {
          primitive: 'button',
          type: 'inline-editable-text',
          label,
          disabled,
          busy: saving,
          ...(value ? { state: { text: textValue(value.slice(0, 240)) } } : {}),
          affordances: disabled
            ? []
            : [
                ...(sealed ? [] : [fillAffordance('Type into this field (it opens with the text typed), then save', 'update')]),
                affordance({
                  name: 'edit',
                  kind: 'invoke',
                  effect: 'update',
                  description: 'Open this field for typing; pass value to open it with that text typed, then save',
                  params: {
                    type: 'object',
                    properties: { value: { type: 'string', description: 'optional: the text to type into the opened field' } },
                  },
                }),
              ],
          onInvoke: (name, args) => {
            if (disabled || (name === 'fill' && sealed)) return;
            const typed = readStringArg(args, 'value') ?? undefined;
            // A fill or an edit carrying text is the change itself: saved now, not left as a draft
            // only a later blur would save. Never on a sealed field.
            if ((name === 'fill' || name === 'edit') && typed !== undefined && !sealed) {
              const next = (maxLength ? typed.slice(0, maxLength) : typed).trim();
              if (next && next !== value) onCommit(next);
            }
            openField(typed);
          },
        },
    open ? sealedHint(ai, sealed) : sealedHint(ai === false ? false : { ...ai, invoke: 'edit', effect: 'update' }, sealed)
  );
  // Both layers are mounted for the length of the crossfade. The one leaving must not hand Assistant its
  // detach (null) after the arriving one has attached, or the registration would lose its element.
  const bindRef = aiRef(aiBinding);
  const bindRefLatest = useRef(bindRef);
  bindRefLatest.current = bindRef;
  const readElRef = useRef<HTMLButtonElement | null>(null);
  const readAiRef = useCallback((el: HTMLButtonElement | null) => {
    if (!el && openRef.current) return;
    readElRef.current = el;
    bindRefLatest.current?.(el);
  }, []);
  const fieldAiRef = useCallback((el: HTMLElement | null) => {
    if (!el && !openRef.current) return;
    bindRefLatest.current?.(el);
  }, []);
  useEffect(() => {
    if (open || !refocusRef.current) return;
    refocusRef.current = false;
    readElRef.current?.focus({ preventScroll: true });
  }, [open]);
  const textareaRef = useMergedRef<HTMLTextAreaElement>(autoSizeTextarea, fieldAiRef);
  const fieldRef = useMergedRef<HTMLTextAreaElement>(textareaRef, nativeChangeRef);
  const inputRef = useMergedRef<HTMLInputElement>(fieldAiRef, nativeChangeRef);
  const reportFocus = aiBinding.props.onFocus as (() => void) | undefined;

  const message = invalid && requiredMessage ? requiredMessage : error;
  const showError = invalid || !!error;
  const fade = reduced ? { duration: 0.1 } : { duration: DURATION.fade, ease: 'easeOut' as const };
  const layer = {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: fade },
    exit: { opacity: 0, transition: { duration: DURATION.out } },
  };

  const readButton = (
    <button
      ref={readAiRef}
      {...(open ? {} : aiAnchor(aiBinding.props))}
      onFocus={open ? undefined : withAiFocus(undefined, aiBinding.props)}
      type="button"
      tabIndex={open ? -1 : undefined}
      disabled={disabled}
      aria-busy={saving || undefined}
      onClick={() => openField()}
      title={readTitle}
      className={cn(
        'block w-full min-w-0 text-left outline-none [overflow-wrap:anywhere]',
        disabled ? 'cursor-default' : 'cursor-text',
        !value && 'text-text-tertiary',
        readClassName
      )}
    >
      {value || emptyText}
    </button>
  );
  const Heading = heading;

  const fieldBase = 'block w-full min-w-0 bg-transparent p-0 outline-none placeholder:text-text-tertiary';
  const field = multiline ? (
    <textarea
      autoFocus
      value={draft}
      maxLength={maxLength}
      rows={1}
      ref={fieldRef}
      {...aiAnchor(aiBinding.props)}
      data-editing="true"
      onFocus={() => {
        abandonedRef.current = false;
        reportFocus?.();
      }}
      onChange={e => {
        const shorthand = listShorthand ? applyListShorthand(e.target.value, e.target.selectionStart) : null;
        if (shorthand) applyEdit(e.target, shorthand, setDraft);
        else setDraft(e.target.value);
        if (e.target.value.trim()) setInvalid(false);
      }}
      onInput={e => autoSizeTextarea(e.currentTarget)}
      onBlur={() => commit()}
      aria-required={required || undefined}
      aria-invalid={showError || undefined}
      onKeyDown={e => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          refocusRef.current = true;
          commit(true);
          return;
        }
        if (listShorthand && e.key === 'Enter' && !e.shiftKey) {
          const el = e.currentTarget;
          const edit = listEditOnEnter(el.value, el.selectionStart, el.selectionEnd);
          if (edit) {
            e.preventDefault();
            applyEdit(el, edit, setDraft);
            autoSizeTextarea(el);
            return;
          }
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          abandon();
        }
      }}
      aria-label={label}
      placeholder={placeholder}
      className={cn(fieldBase, 'resize-none overflow-hidden', fieldClassName)}
    />
  ) : (
    <input
      autoFocus
      value={draft}
      maxLength={maxLength}
      ref={inputRef}
      {...aiAnchor(aiBinding.props)}
      data-editing="true"
      onFocus={e => {
        // Cleared here rather than on open: a host-opened field never passes through the click.
        abandonedRef.current = false;
        e.currentTarget.select();
        reportFocus?.();
      }}
      onChange={e => {
        setDraft(e.target.value);
        if (e.target.value.trim()) setInvalid(false);
      }}
      onBlur={() => commit()}
      aria-required={required || undefined}
      aria-invalid={showError || undefined}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          refocusRef.current = true;
          commit(true);
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          abandon();
        }
      }}
      aria-label={label}
      placeholder={placeholder}
      className={cn(fieldBase, fieldClassName)}
    />
  );

  return (
    <div data-ds-component="InlineEdit" className={cn('flex min-w-0 flex-col', className)}>
      <div
        data-editing={open || undefined}
        data-bare={bare || undefined}
        className={cn(
          // The negative margin keeps the text aligned with the rows around it despite the padding.
          'group/inline relative -mx-1.5 grid w-[calc(100%+12px)] rounded-[10px] border border-transparent px-1.5 py-0.5',
          'transition-[border-color,box-shadow,background-color] duration-150 ease-out',
          !bare && [
            !disabled && 'hover:border-[color:var(--ds-stroke-default-accent-tertiary)] hover:[box-shadow:var(--sys-shadow-card)]',
            // Open: a shallow recess (the text sits in the card), indigo edge and ring while typing.
            'data-[editing=true]:border-[color:var(--ds-stroke-default-accent-primary)] data-[editing=true]:bg-[var(--sys-surface-sunken)] data-[editing=true]:[box-shadow:inset_0_1px_3px_rgb(0_0_0/0.07)] dark:data-[editing=true]:[box-shadow:inset_0_1px_3px_rgb(0_0_0/0.35)]',
            'focus-within:data-[editing=true]:border-[color:var(--ds-stroke-indigo-solid-primary)] focus-within:data-[editing=true]:[box-shadow:var(--ds-shadow-focus-primary)]',
          ],
          // Keyboard focus on the read state, bare or not.
          'has-[button:focus-visible]:[box-shadow:var(--ds-shadow-focus-primary)]',
          showError && '!border-[color:var(--ds-stroke-error-solid-primary)] ![box-shadow:var(--ds-shadow-focus-error)]',
          saving && 'pr-7'
        )}
      >
        <AnimatePresence initial={false}>
          {!open && (
            <motion.div key="read" {...layer} className="min-w-0 [grid-area:1/1]">
              {Heading ? <Heading className={headingClassName}>{readButton}</Heading> : readButton}
            </motion.div>
          )}
          {open && (
            <motion.div key="field" {...layer} className="min-w-0 [grid-area:1/1]">
              {field}
            </motion.div>
          )}
        </AnimatePresence>
        <Presence show={saving} preset="grow" className="pointer-events-none absolute right-1.5 top-1/2 -mt-2 flex size-4 items-center justify-center" aria-hidden>
          <span className="block size-3.5 animate-spin rounded-full border-2 border-[color:var(--sys-indigo)] border-r-transparent motion-reduce:animate-none" />
        </Presence>
      </div>
      <Collapse open={!!message}>
        <p role="alert" className="ds-text-p-xs pt-1 text-[var(--ds-text-error-tertiary)]">
          {message}
        </p>
      </Collapse>
    </div>
  );
}
