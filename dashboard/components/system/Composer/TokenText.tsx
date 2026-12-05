'use client';

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import {
  parseMessage,
  serializeMessage,
  type MessageCapabilities,
  type MessageMark,
  type MessageNode,
} from './messageFormat';

/** A variable a message can hold, written `{key}` in the text and shown as a chip with `label`. */
export interface TextToken {
  key: string;
  label: string;
}

export interface TokenTextHandle {
  /** Puts a variable where the caret was (or at the end when it never was in the editor). */
  insertToken: (key: string) => void;
  /** Types text where the caret was, replacing any selection (an emoji, a pasted address). */
  insertText: (text: string) => void;
  /**
   * Adds a link where the caret was. As plain text (SMS) the address goes in after the selection, spaced from
   * the words around it; on a rich channel the selection, or `label`, becomes the linked text.
   */
  insertLink: (url: string, label?: string) => void;
  /** Turns a formatting mark on or off for the selection (rich channels only). */
  toggleMark: (mark: MessageMark) => void;
  /** The text selected in the editor, if any. */
  selectedText: () => string;
  focus: () => void;
}

export interface TokenTextProps {
  value: string;
  onChange: (value: string) => void;
  tokens: TextToken[];
  /** What the message may hold; by default plain text, with `tokens` as its variables. */
  capabilities?: MessageCapabilities;
  /** The marks on at the caret, as the selection moves (to light up a toolbar). */
  onMarksChange?: (marks: MessageMark[]) => void;
  /** ⌘K / Ctrl+K: asks for a link. */
  onLinkShortcut?: () => void;
  placeholder?: string;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

const PLAIN: Omit<MessageCapabilities, 'variables'> = { emoji: false, links: false, marks: [] };

// A variable's chip: an accent pill inside the line (the Badge accent look, at text size).
const CHIP =
  'mx-0.5 inline-flex select-none items-center rounded-full bg-[var(--ds-bg-surface-indigo-fill-quaternary)] px-2 align-baseline ds-text-p-xs font-medium text-[var(--ds-text-indigo-primary)]';
const LINK = 'text-[var(--ds-text-indigo-primary)] underline underline-offset-2';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The value as editor markup: text in its marks, links as anchors, each known variable as a chip. */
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
      } else {
        html = escapeHtml(node.text);
        if (node.href) html = `<a href="${escapeHtml(node.href)}" class="${LINK}">${html}</a>`;
      }
      if (node.italic) html = `<em>${html}</em>`;
      if (node.bold) html = `<strong>${html}</strong>`;
      return html;
    })
    .join('');
}

/** The editor's content back as runs: chips become variables, line breaks `\n`, tags their marks. */
function fromDom(root: HTMLElement): MessageNode[] {
  const nodes: MessageNode[] = [];
  type Look = { bold?: boolean; italic?: boolean; href?: string };
  const walk = (node: Node, look: Look, first: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      nodes.push({ kind: 'text', text: node.textContent ?? '', ...look });
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.dataset.token) {
      nodes.push({ kind: 'token', key: node.dataset.token, ...(look.bold && { bold: true }), ...(look.italic && { italic: true }) });
      return;
    }
    if (node.tagName === 'BR') {
      nodes.push({ kind: 'text', text: '\n', ...look });
      return;
    }
    // A block the browser made for a new line starts on its own line.
    if ((node.tagName === 'DIV' || node.tagName === 'P') && !first) nodes.push({ kind: 'text', text: '\n', ...look });
    const next: Look = { ...look };
    const weight = node.style.fontWeight;
    if (node.tagName === 'STRONG' || node.tagName === 'B' || weight === 'bold' || Number(weight) >= 600) next.bold = true;
    if (node.tagName === 'EM' || node.tagName === 'I' || node.style.fontStyle === 'italic') next.italic = true;
    if (node.tagName === 'A' && node.getAttribute('href')) next.href = node.getAttribute('href')!;
    node.childNodes.forEach((child, i) => walk(child, next, i === 0));
  };
  root.childNodes.forEach((child, i) => walk(child, {}, i === 0));
  return nodes;
}

const isMod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey;

/**
 * A message field whose variables (`{first_name}`) show as chips. What it accepts follows the channel: SMS
 * takes plain text only (no bold or italic, even from shortcuts, the browser's Format menu, a paste or a
 * drop); a rich channel adds marks and linked text. Inserting from a toolbar lands where the caret last was.
 */
export const TokenText = forwardRef<TokenTextHandle, TokenTextProps>(function TokenText(
  { value, onChange, tokens, capabilities, onMarksChange, onLinkShortcut, placeholder, ariaLabel, disabled, className },
  ref
) {
  const caps: MessageCapabilities = capabilities ?? { ...PLAIN, variables: tokens.length > 0 };
  const keys = tokens.map(t => t.key);
  const marks = new Set(caps.marks);
  const el = useRef<HTMLDivElement>(null);
  // What the editor last reported: a value that differs came from outside and is drawn afresh.
  const emitted = useRef<string | null>(null);
  // Where the caret last was inside the editor, so a toolbar's popover can insert there after taking focus.
  const caret = useRef<Range | null>(null);
  const latest = useRef({ caps, onMarksChange });
  useEffect(() => {
    latest.current = { caps, onMarksChange };
  });

  useLayoutEffect(() => {
    const root = el.current;
    if (!root || value === emitted.current) return;
    root.innerHTML = toHtml(parseMessage(value, caps, keys), tokens);
    emitted.current = value;
    // Only the value redraws; capabilities and tokens are fixed for an editor's life (it is keyed by mode).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Track the caret, and report the marks under it.
  useEffect(() => {
    const onSelection = () => {
      const root = el.current;
      const sel = window.getSelection();
      if (!root || !sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) return;
      caret.current = range.cloneRange();
      const { caps: c, onMarksChange: report } = latest.current;
      if (report && c.marks.length > 0) {
        report(c.marks.filter(m => safeQuery(m === 'bold' ? 'bold' : 'italic')));
      }
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  // The browser's own formatting (the Format menu, a shortcut it handles first) only where the channel shows it.
  useEffect(() => {
    const root = el.current;
    if (!root) return;
    const onBeforeInput = (e: InputEvent) => {
      const allowed = latest.current.caps.marks;
      if (!e.inputType.startsWith('format')) return;
      const ok =
        (e.inputType === 'formatBold' && allowed.includes('bold')) ||
        (e.inputType === 'formatItalic' && allowed.includes('italic'));
      if (!ok) e.preventDefault();
    };
    root.addEventListener('beforeinput', onBeforeInput);
    return () => root.removeEventListener('beforeinput', onBeforeInput);
  }, []);

  const emit = () => {
    const root = el.current;
    if (!root) return;
    const next = serializeMessage(fromDom(root), caps);
    emitted.current = next;
    onChange(next);
  };

  /** Focuses the editor with the caret back where it was, or at the end. */
  const restoreCaret = (): Range | null => {
    const root = el.current;
    const sel = window.getSelection();
    if (!root || !sel) return null;
    // Still in the editor: the live caret is the truth (a fast key can beat the selection event).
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

  /** Puts nodes at the range, the caret after them. */
  const place = (range: Range, ...nodes: Node[]) => {
    range.deleteContents();
    for (let i = nodes.length - 1; i >= 0; i--) range.insertNode(nodes[i]);
    range.setStartAfter(nodes[nodes.length - 1]);
    range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    caret.current = range.cloneRange();
  };

  /** Types text at the caret, through the browser where it can (so Undo works), by hand where it can't. */
  const typeText = (text: string) => {
    const range = restoreCaret();
    if (!range) return;
    if (!safeCommand('insertText', text)) place(range, document.createTextNode(text));
    emit();
  };

  /** The character just before the caret, to space an inserted address from the word before it. */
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
      if (!range || !token || !caps.variables) return;
      const chip = document.createElement('span');
      chip.contentEditable = 'false';
      chip.dataset.token = token.key;
      chip.className = CHIP;
      chip.textContent = token.label;
      place(range, chip, document.createTextNode(' '));
      emit();
    },
    insertLink: (url, label) => {
      if (!caps.links) return;
      const range = restoreCaret();
      if (!range) return;
      if (caps.links === 'plain') {
        // The words stay; the address follows them, set apart by spaces.
        range.collapse(false);
        const lead = /\S/.test(charBefore(range)) ? ' ' : '';
        place(range, document.createTextNode(`${lead}${url} `));
        emit();
        return;
      }
      const a = document.createElement('a');
      a.href = url;
      a.className = LINK;
      if (range.collapsed) a.textContent = label?.trim() || url;
      else a.appendChild(range.extractContents());
      place(range, a, document.createTextNode(' '));
      emit();
    },
    toggleMark: mark => {
      if (!marks.has(mark) || !restoreCaret()) return;
      safeCommand('styleWithCSS', 'false');
      safeCommand(mark === 'bold' ? 'bold' : 'italic');
      emit();
    },
  }));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // New lines as text, not as the blocks browsers make, so the value keeps exactly what was typed.
    if (e.key === 'Enter') {
      e.preventDefault();
      typeText('\n');
      return;
    }
    if (!isMod(e) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'b' || k === 'i' || k === 'u') {
      // The browser would format the text whatever the channel; it formats only where the channel shows it.
      e.preventDefault();
      const mark: MessageMark | null = k === 'b' ? 'bold' : k === 'i' ? 'italic' : null;
      if (mark && marks.has(mark)) {
        safeCommand('styleWithCSS', 'false');
        safeCommand(mark);
        emit();
      }
    } else if (k === 'k' && caps.links && onLinkShortcut) {
      e.preventDefault();
      onLinkShortcut();
    }
  };

  // Pasted and dropped text arrives as plain text, wherever it came from.
  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    if (text) typeText(text);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.dataTransfer.getData('text/plain');
    if (!text) return;
    const doc = document as Document & {
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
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
    if (at && el.current?.contains(at.startContainer)) caret.current = at;
    typeText(text);
  };

  return (
    <div className="relative min-w-0 flex-1">
      {!value && placeholder && (
        <span aria-hidden className="ds-text-p-md pointer-events-none absolute left-0 top-0 text-[var(--ds-text-default-tertiary)]">
          {placeholder}
        </span>
      )}
      <div
        ref={el}
        role="textbox"
        aria-multiline
        aria-label={ariaLabel}
        aria-disabled={disabled || undefined}
        contentEditable={!disabled}
        suppressContentEditableWarning
        onInput={emit}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onDrop={onDrop}
        className={cn(
          'ds-text-p-md min-h-[96px] w-full whitespace-pre-wrap break-words text-[var(--ds-text-default-primary)] outline-none',
          '[&_strong]:font-semibold [&_em]:italic',
          className
        )}
      />
    </div>
  );
});

/** `document.execCommand`, which is deprecated but still the only way to edit with the browser's undo. */
function safeCommand(command: string, arg?: string): boolean {
  try {
    return typeof document.execCommand === 'function' && document.execCommand(command, false, arg);
  } catch {
    return false;
  }
}

function safeQuery(command: string): boolean {
  try {
    return typeof document.queryCommandState === 'function' && document.queryCommandState(command);
  } catch {
    return false;
  }
}

