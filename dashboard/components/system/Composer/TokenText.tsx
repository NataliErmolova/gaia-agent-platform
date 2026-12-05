'use client';
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent, } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { parseMessage, serializeMessage, type MessageCapabilities, type MessageMark, type MessageNode, } from './messageFormat';
export interface TextToken {
    key: string;
    label: string;
}
export interface TokenTextHandle {
    insertToken: (key: string) => void;
    insertText: (text: string) => void;
    insertLink: (url: string, label?: string) => void;
    toggleMark: (mark: MessageMark) => void;
    selectedText: () => string;
    focus: () => void;
}
export interface TokenTextProps {
    value: string;
    onChange: (value: string) => void;
    tokens: TextToken[];
    capabilities?: MessageCapabilities;
    onMarksChange?: (marks: MessageMark[]) => void;
    onLinkShortcut?: () => void;
    placeholder?: string;
    ariaLabel: string;
    disabled?: boolean;
    className?: string;
}
const PLAIN: Omit<MessageCapabilities, 'variables'> = { emoji: false, links: false, marks: [] };
const CHIP = 'mx-0.5 inline-flex select-none items-center rounded-full bg-[var(--ds-bg-surface-indigo-fill-quaternary)] px-2 align-baseline ds-text-p-xs font-medium text-[var(--ds-text-indigo-primary)]';
const LINK = 'text-[var(--ds-text-indigo-primary)] underline underline-offset-2';
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function toHtml(nodes: MessageNode[], tokens: TextToken[]): string {
    const byKey = new Map(tokens.map(t => [t.key, t]));
    return nodes
        .map(node => {
        let html: string;
        if (node.kind === 'token') {
            const token = byKey.get(node.key);
            html = token
                ? `<span contenteditable="false" data-token="${token.key}" class="${CHIP}">${escapeHtml(token.label)}</span>`
                : escapeHtml(`{${node.key}}`);
        }
        else {
            html = escapeHtml(node.text);
            if (node.href)
                html = `<a href="${escapeHtml(node.href)}" class="${LINK}">${html}</a>`;
        }
        if (node.italic)
            html = `<em>${html}</em>`;
        if (node.bold)
            html = `<strong>${html}</strong>`;
        return html;
    })
        .join('');
}
function fromDom(root: HTMLElement): MessageNode[] {
    const nodes: MessageNode[] = [];
    type Look = {
        bold?: boolean;
        italic?: boolean;
        href?: string;
    };
    const walk = (node: Node, look: Look, first: boolean) => {
        if (node.nodeType === Node.TEXT_NODE) {
            nodes.push({ kind: 'text', text: node.textContent ?? '', ...look });
            return;
        }
        if (!(node instanceof HTMLElement))
            return;
        if (node.dataset.token) {
            nodes.push({ kind: 'token', key: node.dataset.token, ...(look.bold && { bold: true }), ...(look.italic && { italic: true }) });
            return;
        }
        if (node.tagName === 'BR') {
            nodes.push({ kind: 'text', text: '\n', ...look });
            return;
        }
        if ((node.tagName === 'DIV' || node.tagName === 'P') && !first)
            nodes.push({ kind: 'text', text: '\n', ...look });
        const next: Look = { ...look };
        const weight = node.style.fontWeight;
        if (node.tagName === 'STRONG' || node.tagName === 'B' || weight === 'bold' || Number(weight) >= 600)
            next.bold = true;
        if (node.tagName === 'EM' || node.tagName === 'I' || node.style.fontStyle === 'italic')
            next.italic = true;
        if (node.tagName === 'A' && node.getAttribute('href'))
            next.href = node.getAttribute('href')!;
        node.childNodes.forEach((child, i) => walk(child, next, i === 0));
    };
    root.childNodes.forEach((child, i) => walk(child, {}, i === 0));
    return nodes;
}
const isMod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey;
export const TokenText = forwardRef<TokenTextHandle, TokenTextProps>(function TokenText({ value, onChange, tokens, capabilities, onMarksChange, onLinkShortcut, placeholder, ariaLabel, disabled, className }, ref) {
    const caps: MessageCapabilities = capabilities ?? { ...PLAIN, variables: tokens.length > 0 };
    const keys = tokens.map(t => t.key);
    const marks = new Set(caps.marks);
    const el = useRef<HTMLDivElement>(null);
    const emitted = useRef<string | null>(null);
    const caret = useRef<Range | null>(null);
    const latest = useRef({ caps, onMarksChange });
    useEffect(() => {
        latest.current = { caps, onMarksChange };
    });
    useLayoutEffect(() => {
        const root = el.current;
        if (!root || value === emitted.current)
            return;
        root.innerHTML = toHtml(parseMessage(value, caps, keys), tokens);
        emitted.current = value;
    }, [value]);
    useEffect(() => {
        const onSelection = () => {
            const root = el.current;
            const sel = window.getSelection();
            if (!root || !sel || sel.rangeCount === 0)
                return;
            const range = sel.getRangeAt(0);
            if (!root.contains(range.commonAncestorContainer))
                return;
            caret.current = range.cloneRange();
            const { caps: c, onMarksChange: report } = latest.current;
            if (report && c.marks.length > 0) {
                report(c.marks.filter(m => safeQuery(m === 'bold' ? 'bold' : 'italic')));
            }
        };
        document.addEventListener('selectionchange', onSelection);
        return () => document.removeEventListener('selectionchange', onSelection);
    }, []);
    useEffect(() => {
        const root = el.current;
        if (!root)
            return;
        const onBeforeInput = (e: InputEvent) => {
            const allowed = latest.current.caps.marks;
            if (!e.inputType.startsWith('format'))
                return;
            const ok = (e.inputType === 'formatBold' && allowed.includes('bold')) ||
                (e.inputType === 'formatItalic' && allowed.includes('italic'));
            if (!ok)
                e.preventDefault();
        };
        root.addEventListener('beforeinput', onBeforeInput);
        return () => root.removeEventListener('beforeinput', onBeforeInput);
    }, []);
    const emit = () => {
        const root = el.current;
        if (!root)
            return;
        const next = serializeMessage(fromDom(root), caps);
        emitted.current = next;
        onChange(next);
    };
    const restoreCaret = (): Range | null => {
        const root = el.current;
        const sel = window.getSelection();
        if (!root || !sel)
            return null;
        if (document.activeElement === root && sel.rangeCount > 0 && root.contains(sel.getRangeAt(0).commonAncestorContainer)) {
            return sel.getRangeAt(0);
        }
        root.focus({ preventScroll: true });
        let range = caret.current && root.contains(caret.current.startContainer) ? caret.current : null;
        if (!range) {
            range = document.createRange();
            range.selectNodeContents(root);
            range.collapse(false);
        }
        sel.removeAllRanges();
        sel.addRange(range);
        return range;
    };
    const place = (range: Range, ...nodes: Node[]) => {
        range.deleteContents();
        for (let i = nodes.length - 1; i >= 0; i--)
            range.insertNode(nodes[i]);
        range.setStartAfter(nodes[nodes.length - 1]);
        range.collapse(true);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        caret.current = range.cloneRange();
    };
    const typeText = (text: string) => {
        const range = restoreCaret();
        if (!range)
            return;
        if (!safeCommand('insertText', text))
            place(range, document.createTextNode(text));
        emit();
    };
    const charBefore = (range: Range): string => {
        const root = el.current!;
        const before = document.createRange();
        before.selectNodeContents(root);
        before.setEnd(range.startContainer, range.startOffset);
        return before.toString().slice(-1);
    };
    useImperativeHandle(ref, () => ({
        focus: () => el.current?.focus(),
        selectedText: () => {
            const root = el.current;
            return root && caret.current && root.contains(caret.current.startContainer) ? caret.current.toString() : '';
        },
        insertText: typeText,
        insertToken: key => {
            const token = tokens.find(t => t.key === key);
            const range = restoreCaret();
            if (!range || !token || !caps.variables)
                return;
            const chip = document.createElement('span');
            chip.contentEditable = 'false';
            chip.dataset.token = token.key;
            chip.className = CHIP;
            chip.textContent = token.label;
            place(range, chip, document.createTextNode(' '));
            emit();
        },
        insertLink: (url, label) => {
            if (!caps.links)
                return;
            const range = restoreCaret();
            if (!range)
                return;
            if (caps.links === 'plain') {
                range.collapse(false);
                const lead = /\S/.test(charBefore(range)) ? ' ' : '';
                place(range, document.createTextNode(`${lead}${url} `));
                emit();
                return;
            }
            const a = document.createElement('a');
            a.href = url;
            a.className = LINK;
            if (range.collapsed)
                a.textContent = label?.trim() || url;
            else
                a.appendChild(range.extractContents());
            place(range, a, document.createTextNode(' '));
            emit();
        },
        toggleMark: mark => {
            if (!marks.has(mark) || !restoreCaret())
                return;
            safeCommand('styleWithCSS', 'false');
            safeCommand(mark === 'bold' ? 'bold' : 'italic');
            emit();
        },
    }));
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            typeText('\n');
            return;
        }
        if (!isMod(e) || e.altKey)
            return;
        const k = e.key.toLowerCase();
        if (k === 'b' || k === 'i' || k === 'u') {
            e.preventDefault();
            const mark: MessageMark | null = k === 'b' ? 'bold' : k === 'i' ? 'italic' : null;
            if (mark && marks.has(mark)) {
                safeCommand('styleWithCSS', 'false');
                safeCommand(mark);
                emit();
            }
        }
        else if (k === 'k' && caps.links && onLinkShortcut) {
            e.preventDefault();
            onLinkShortcut();
        }
    };
    const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
        e.preventDefault();
        const text = e.clipboardData.getData('text/plain');
        if (text)
            typeText(text);
    };
    const onDrop = (e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        const text = e.dataTransfer.getData('text/plain');
        if (!text)
            return;
        const doc = document as Document & {
            caretRangeFromPoint?: (x: number, y: number) => Range | null;
            caretPositionFromPoint?: (x: number, y: number) => {
                offsetNode: Node;
                offset: number;
            } | null;
        };
        let at = doc.caretRangeFromPoint?.(e.clientX, e.clientY) ?? null;
        if (!at && doc.caretPositionFromPoint) {
            const pos = doc.caretPositionFromPoint(e.clientX, e.clientY);
            if (pos) {
                at = document.createRange();
                at.setStart(pos.offsetNode, pos.offset);
                at.collapse(true);
            }
        }
        if (at && el.current?.contains(at.startContainer))
            caret.current = at;
        typeText(text);
    };
    return (<div className="relative min-w-0 flex-1">
      {!value && placeholder && (<span aria-hidden className="ds-text-p-md pointer-events-none absolute left-0 top-0 text-[var(--ds-text-default-tertiary)]">
          {placeholder}
        </span>)}
      <div ref={el} role="textbox" aria-multiline aria-label={ariaLabel} aria-disabled={disabled || undefined} contentEditable={!disabled} suppressContentEditableWarning onInput={emit} onKeyDown={onKeyDown} onPaste={onPaste} onDrop={onDrop} className={cn('ds-text-p-md min-h-[96px] w-full whitespace-pre-wrap break-words text-[var(--ds-text-default-primary)] outline-none', '[&_strong]:font-semibold [&_em]:italic', className)}/>
    </div>);
});
function safeCommand(command: string, arg?: string): boolean {
    try {
        return typeof document.execCommand === 'function' && document.execCommand(command, false, arg);
    }
    catch {
        return false;
    }
}
function safeQuery(command: string): boolean {
    try {
        return typeof document.queryCommandState === 'function' && document.queryCommandState(command);
    }
    catch {
        return false;
    }
}
