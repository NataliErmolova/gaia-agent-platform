export interface ListEdit {
    value: string;
    caret: number;
}
const BULLET = '•';
const BOX_EMPTY = '☐';
const BOX_TICKED = '☑';
const SHORTHAND: {
    pattern: RegExp;
    marker: string;
}[] = [
    { pattern: /^(\s*)[*-]$/, marker: BULLET },
    { pattern: /^(\s*)\[\]$/, marker: BOX_EMPTY },
    { pattern: /^(\s*)\[\s\]$/, marker: BOX_EMPTY },
    { pattern: /^(\s*)\[[xX]\]$/, marker: BOX_TICKED },
];
const BARE_NUMBER = /^(\s*)(\d{1,9})([).])$/;
function markerFor(bare: string): string | null {
    for (const { pattern, marker } of SHORTHAND) {
        const match = pattern.exec(bare);
        if (match)
            return `${match[1]}${marker} `;
    }
    const numbered = BARE_NUMBER.exec(bare);
    return numbered ? `${numbered[1]}${numbered[2]}${numbered[3]} ` : null;
}
const MARKED = new RegExp(`^(\\s*)([${BULLET}${BOX_EMPTY}${BOX_TICKED}]) (.*)$`);
const NUMBERED = /^(\s*)(\d{1,9})([).]) (.*)$/;
function lineStartAt(value: string, caret: number): number {
    return value.lastIndexOf('\n', caret - 1) + 1;
}
export function applyListShorthand(value: string, caret: number): ListEdit | null {
    const start = lineStartAt(value, caret);
    const typed = value.slice(start, caret);
    if (!typed.endsWith(' '))
        return null;
    const replacement = markerFor(typed.slice(0, -1));
    if (!replacement || replacement === typed)
        return null;
    return {
        value: value.slice(0, start) + replacement + value.slice(caret),
        caret: start + replacement.length,
    };
}
export function listEditOnEnter(value: string, selectionStart: number, selectionEnd: number): ListEdit | null {
    if (selectionStart !== selectionEnd)
        return null;
    const caret = selectionStart;
    const newline = value.indexOf('\n', caret);
    if (caret !== (newline === -1 ? value.length : newline))
        return null;
    const start = lineStartAt(value, caret);
    const line = value.slice(start, caret);
    const unfinished = markerFor(line);
    if (unfinished) {
        return {
            value: value.slice(0, start) + unfinished + value.slice(caret),
            caret: start + unfinished.length,
        };
    }
    const marked = MARKED.exec(line);
    const numbered = marked ? null : NUMBERED.exec(line);
    if (!marked && !numbered)
        return null;
    const written = marked ? marked[3] : numbered![4];
    if (!written.trim()) {
        return { value: value.slice(0, start) + value.slice(caret), caret: start };
    }
    const next = marked
        ? `${marked[1]}${marked[2]} `
        :
            `${numbered![1]}${Number(numbered![2]) + 1}${numbered![3]} `;
    const insert = `\n${marked && marked[2] === BOX_TICKED ? `${marked[1]}${BOX_EMPTY} ` : next}`;
    return {
        value: value.slice(0, caret) + insert + value.slice(caret),
        caret: caret + insert.length,
    };
}
export function applyEdit(el: HTMLTextAreaElement, edit: ListEdit, onChange: (next: string) => void): void {
    el.value = edit.value;
    el.setSelectionRange(edit.caret, edit.caret);
    onChange(edit.value);
}
