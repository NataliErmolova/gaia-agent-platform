/**
 * List shorthand for the plain-text fields a task is written in.
 *
 * Typing `* `, `- ` or `[] ` at the start of a line turns it into a bullet or a ballot box — as
 * does Enter, for somebody who typed the marker and went straight for it — and Enter otherwise
 * carries whatever marker the line is wearing onto the next one — `1)` counting up to `2)`,
 * a bullet staying a bullet. Enter on an item nobody wrote anything in takes the marker off again,
 * which is how every editor that does this ends a list.
 *
 * PLAIN TEXT, deliberately, and the reason is the rest of the product. A task's description is a
 * `String` on the wire and is read back in half a dozen places that are not this field — the board
 * card's two-line clamp, the case file's ticket strip, a notification. Markdown stored as markdown
 * would show its own syntax in all of them, and rich text would need a renderer in each. A bullet
 * that IS the character `•` needs nothing anywhere: it survives the round trip, it reads correctly
 * everywhere it lands, and it can be edited by anyone who can use a keyboard.
 *
 * The conversion only ever fires at the START of a line, so `2 * 3` and `a[] b` are left alone.
 */

/** A textarea's text and where the caret should sit once it has been applied. */
export interface ListEdit {
  value: string;
  caret: number;
}

/** `•` and the two boxes, as they appear once converted. */
const BULLET = '•';
const BOX_EMPTY = '☐';
const BOX_TICKED = '☑';

/**
 * What the reader typed, and what it becomes — matched WITHOUT the trailing space, because the
 * space is only one of the two things that can finish a marker. Enter is the other.
 */
const SHORTHAND: { pattern: RegExp; marker: string }[] = [
  { pattern: /^(\s*)[*-]$/, marker: BULLET },
  { pattern: /^(\s*)\[\]$/, marker: BOX_EMPTY },
  { pattern: /^(\s*)\[\s\]$/, marker: BOX_EMPTY },
  { pattern: /^(\s*)\[[xX]\]$/, marker: BOX_TICKED },
];

/** `1)` and `1.`, which need no character swapping — only the space that makes them a list line. */
const BARE_NUMBER = /^(\s*)(\d{1,9})([).])$/;

/** The finished marker a bare one becomes, or null when the line is not one. */
function markerFor(bare: string): string | null {
  for (const { pattern, marker } of SHORTHAND) {
    const match = pattern.exec(bare);
    if (match) return `${match[1]}${marker} `;
  }
  const numbered = BARE_NUMBER.exec(bare);
  return numbered ? `${numbered[1]}${numbered[2]}${numbered[3]} ` : null;
}

/** A line already wearing a bullet or a box: indent, marker, and whatever was written after it. */
const MARKED = new RegExp(`^(\\s*)([${BULLET}${BOX_EMPTY}${BOX_TICKED}]) (.*)$`);
/** A numbered line — `1)` or `1.`, which are the two ways people write one. */
const NUMBERED = /^(\s*)(\d{1,9})([).]) (.*)$/;

/** Where the line the caret sits on begins. */
function lineStartAt(value: string, caret: number): number {
  return value.lastIndexOf('\n', caret - 1) + 1;
}

/**
 * Convert the marker that was just typed, if that is what the last keystroke completed.
 *
 * Called from `onChange`, where the space that ends the shorthand has already landed in the value.
 * Returns `null` when nothing applies, which is almost every keystroke — the caller then does
 * nothing and the field behaves exactly as it did before.
 */
export function applyListShorthand(value: string, caret: number): ListEdit | null {
  const start = lineStartAt(value, caret);
  const typed = value.slice(start, caret);
  if (!typed.endsWith(' ')) return null;
  const replacement = markerFor(typed.slice(0, -1));
  // `1) ` is already what `1)` becomes, so the numbered forms match here and change nothing. Saying
  // so costs one comparison and keeps a keystroke from writing the value it already had.
  if (!replacement || replacement === typed) return null;
  return {
    value: value.slice(0, start) + replacement + value.slice(caret),
    caret: start + replacement.length,
  };
}

/**
 * What Enter does on a list line: finish a marker that was typed but not spaced, carry the current
 * line's marker onto the next one, or end the list.
 *
 * Returns `null` when the line is none of those, when text is selected (replacing a selection is
 * not continuing a list), or when the caret is not at the end of the line — splitting a line in
 * half should not invent a marker in the middle of it.
 */
export function listEditOnEnter(
  value: string,
  selectionStart: number,
  selectionEnd: number
): ListEdit | null {
  if (selectionStart !== selectionEnd) return null;
  const caret = selectionStart;
  // The caret has to be at the END of its line. A line with no newline after it ends at the end of
  // the text, not at the caret — reading that as "already at the end" let Enter in the middle of
  // `• milk` cut it in half and put a bullet in front of `ilk`.
  const newline = value.indexOf('\n', caret);
  if (caret !== (newline === -1 ? value.length : newline)) return null;

  const start = lineStartAt(value, caret);
  const line = value.slice(start, caret);

  // A marker typed but not yet finished. A space is the usual way to close one; somebody who types
  // `*` and goes straight for Enter means the same thing by it, and got a plain newline and a
  // literal asterisk instead. The Enter is spent on the marker and the caret waits at the end of
  // it, because an empty item is what was just asked for — not a second one under it.
  const unfinished = markerFor(line);
  if (unfinished) {
    return {
      value: value.slice(0, start) + unfinished + value.slice(caret),
      caret: start + unfinished.length,
    };
  }

  const marked = MARKED.exec(line);
  const numbered = marked ? null : NUMBERED.exec(line);
  if (!marked && !numbered) return null;

  // An item with nothing written in it is the reader saying the list is over. The marker comes off
  // and the caret stays where it is, rather than a blank bullet being carried down the page.
  const written = marked ? marked[3] : numbered![4];
  if (!written.trim()) {
    return { value: value.slice(0, start) + value.slice(caret), caret: start };
  }

  const next = marked
    ? `${marked[1]}${marked[2]} `
    : // A ticked box continues as an empty one; nothing else would make sense.
      `${numbered![1]}${Number(numbered![2]) + 1}${numbered![3]} `;
  const insert = `\n${marked && marked[2] === BOX_TICKED ? `${marked[1]}${BOX_EMPTY} ` : next}`;
  return {
    value: value.slice(0, caret) + insert + value.slice(caret),
    caret: caret + insert.length,
  };
}

/**
 * Put an edit onto the element and tell the caller its new value.
 *
 * The DOM is written FIRST and the caret placed on it, then `onChange` is called. A controlled
 * textarea whose next value already matches what is in the element is left alone by React, so the
 * caret stays where this put it — set it after the re-render instead and it jumps to the end of the
 * text on every bullet.
 */
export function applyEdit(
  el: HTMLTextAreaElement,
  edit: ListEdit,
  onChange: (next: string) => void
): void {
  el.value = edit.value;
  el.setSelectionRange(edit.caret, edit.caret);
  onChange(edit.value);
}
