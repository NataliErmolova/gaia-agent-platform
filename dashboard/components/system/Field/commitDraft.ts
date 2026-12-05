'use client';
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
type FieldElement = HTMLInputElement | HTMLTextAreaElement;
export function useCommitDraft(saved: string | undefined, onCommit: ((next: string) => void) | undefined, multiline: boolean) {
    const [draft, setDraft] = useState(saved ?? '');
    const editing = useRef(false);
    const cancelled = useRef(false);
    useEffect(() => {
        if (!editing.current)
            setDraft(saved ?? '');
    }, [saved]);
    if (!onCommit)
        return null;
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
            if (next !== savedText.trim())
                onCommit(next);
        },
        onKeyDown: (event: KeyboardEvent<FieldElement>) => {
            if (event.key === 'Escape' && draft !== savedText) {
                event.preventDefault();
                event.stopPropagation();
                cancelled.current = true;
                setDraft(savedText);
                event.currentTarget.blur();
            }
            else if (event.key === 'Enter' && !multiline && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.blur();
            }
        },
    };
}
export function chain<E>(a: ((event: E) => void) | undefined, b: ((event: E) => void) | undefined) {
    if (!a)
        return b;
    if (!b)
        return a;
    return (event: E) => {
        a(event);
        b(event);
    };
}
