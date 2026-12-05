'use client';

import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';

type FieldElement = HTMLInputElement | HTMLTextAreaElement;

/**
 * A field that saves when it is left (Input / Textarea `onCommit`): the field keeps its own draft, so
 * nothing saves while the member types. Leaving the field saves a changed value (trimmed); Enter
 * saves a single line; Escape puts the saved value back. Escape on an unchanged field is left alone,
 * so it still closes the panel the field sits in. A new saved value from outside replaces the draft
 * only while the field is not being edited.
 */
export function useCommitDraft(saved: string | undefined, onCommit: ((next: string) => void) | undefined, multiline: boolean) {
  const [draft, setDraft] = useState(saved ?? '');
  const editing = useRef(false);
  const cancelled = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(saved ?? '');
  }, [saved]);
  if (!onCommit) return null;
  const savedText = saved ?? '';
  return {
    value: draft,
    onChange: (event: ChangeEvent<FieldElement>) => setDraft(event.target.value),
    onFocus: () => {
      editing.current = true;
      cancelled.current = false;
    },
    onBlur: () => {
      editing.current = false;
      if (cancelled.current) {
        cancelled.current = false;
        return;
      }
      const next = draft.trim();
      if (next !== savedText.trim()) onCommit(next);
    },
    onKeyDown: (event: KeyboardEvent<FieldElement>) => {
      if (event.key === 'Escape' && draft !== savedText) {
        // Undo the typing; the panel stays open (the layer stack skips a handled Escape).
        event.preventDefault();
        event.stopPropagation();
        cancelled.current = true;
        setDraft(savedText);
        event.currentTarget.blur();
      } else if (event.key === 'Enter' && !multiline && !event.nativeEvent.isComposing) {
        event.preventDefault();
        event.currentTarget.blur();
      }
    },
  };
}

/** Calls both handlers, the caller's first. */
export function chain<E>(a: ((event: E) => void) | undefined, b: ((event: E) => void) | undefined) {
  if (!a) return b;
  if (!b) return a;
  return (event: E) => {
    a(event);
    b(event);
  };
}
