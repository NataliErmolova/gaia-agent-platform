export type MessageMark = 'bold' | 'italic';
export interface MessageCapabilities {
    variables: boolean;
    emoji: boolean;
    links: 'plain' | 'rich' | false;
    marks: readonly MessageMark[];
}
export type MessageNode = {
    kind: 'text';
    text: string;
    bold?: boolean;
    italic?: boolean;
    href?: string;
} | {
    kind: 'token';
    key: string;
    bold?: boolean;
    italic?: boolean;
};
const TOKEN = /^\{([a-z_]+)\}/;
const LINK = /^\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)/;
const ESCAPABLE = /[\\*_[\]]/g;
export const isRich = (caps: MessageCapabilities) => caps.marks.length > 0 || caps.links === 'rich';
const sameLook = (a: MessageNode, b: MessageNode) => a.kind === 'text' && b.kind === 'text' && !!a.bold === !!b.bold && !!a.italic === !!b.italic && a.href === b.href;
export function normalizeNodes(nodes: MessageNode[]): MessageNode[] {
    const out: MessageNode[] = [];
    for (const node of nodes) {
        if (node.kind === 'text' && !node.text)
            continue;
        const last = out[out.length - 1];
        if (last && node.kind === 'text' && sameLook(last, node)) {
            out[out.length - 1] = { ...last, text: (last as {
                    text: string;
                }).text + node.text } as MessageNode;
        }
        else {
            out.push(node);
        }
    }
    return out;
}
export function parseMessage(value: string, caps: MessageCapabilities, tokens: readonly string[]): MessageNode[] {
    const known = new Set(caps.variables ? tokens : []);
    const nodes: MessageNode[] = [];
    const marks = { bold: false, italic: false };
    const allow = new Set(caps.marks);
    const rich = isRich(caps);
    let text = '';
    const flush = () => {
        if (text)
            nodes.push({ kind: 'text', text, ...(marks.bold && { bold: true }), ...(marks.italic && { italic: true }) });
        text = '';
    };
    let i = 0;
    while (i < value.length) {
        const rest = value.slice(i);
        const token = TOKEN.exec(rest);
        if (token && known.has(token[1])) {
            flush();
            nodes.push({ kind: 'token', key: token[1], ...(marks.bold && { bold: true }), ...(marks.italic && { italic: true }) });
            i += token[0].length;
            continue;
        }
        if (rich) {
            if (rest[0] === '\\' && rest.length > 1 && /[\\*_[\]]/.test(rest[1])) {
                text += rest[1];
                i += 2;
                continue;
            }
            if (allow.has('bold') && rest.startsWith('**') && (marks.bold || closes(value, i + 2, '**'))) {
                flush();
                marks.bold = !marks.bold;
                i += 2;
                continue;
            }
            if (allow.has('italic') && rest[0] === '_' && (marks.italic || closes(value, i + 1, '_'))) {
                flush();
                marks.italic = !marks.italic;
                i += 1;
                continue;
            }
            const link = caps.links === 'rich' ? LINK.exec(rest) : null;
            if (link) {
                flush();
                const label = link[1].replace(/\\(.)/g, '$1');
                nodes.push({
                    kind: 'text',
                    text: label,
                    href: link[2],
                    ...(marks.bold && { bold: true }),
                    ...(marks.italic && { italic: true }),
                });
                i += link[0].length;
                continue;
            }
        }
        text += value[i];
        i += 1;
    }
    flush();
    return normalizeNodes(nodes);
}
function closes(value: string, from: number, marker: string): boolean {
    for (let j = from; j < value.length; j++) {
        if (value[j] === '\\') {
            j++;
            continue;
        }
        if (value.startsWith(marker, j))
            return j > from;
    }
    return false;
}
export function serializeMessage(nodes: MessageNode[], caps: MessageCapabilities): string {
    const rich = isRich(caps);
    const allow = new Set(caps.marks);
    let out = '';
    const open = { bold: false, italic: false };
    const closeTo = (bold: boolean, italic: boolean) => {
        const closeBold = open.bold && !bold;
        const closeItalic = open.italic && !italic;
        if (!closeBold && !closeItalic)
            return;
        const trail = /\s*$/.exec(out)![0];
        out = out.slice(0, out.length - trail.length);
        if (closeItalic) {
            out += '_';
            open.italic = false;
        }
        if (closeBold) {
            out += '**';
            open.bold = false;
        }
        out += trail;
    };
    const openTo = (bold: boolean, italic: boolean) => {
        if (bold && !open.bold) {
            out += '**';
            open.bold = true;
        }
        if (italic && !open.italic) {
            out += '_';
            open.italic = true;
        }
    };
    for (const node of normalizeNodes(nodes)) {
        const bold = rich && allow.has('bold') && !!node.bold;
        const italic = rich && allow.has('italic') && !!node.italic;
        let piece: string;
        if (node.kind === 'token') {
            if (!caps.variables)
                continue;
            piece = `{${node.key}}`;
        }
        else if (!rich) {
            piece = node.text;
        }
        else {
            piece = node.text.replace(ESCAPABLE, '\\$&');
            if (node.href && caps.links === 'rich')
                piece = `[${piece}](${node.href})`;
        }
        closeTo(bold, italic);
        const lead = bold !== open.bold || italic !== open.italic ? /^\s*/.exec(piece)![0] : '';
        out += lead;
        openTo(bold, italic);
        out += piece.slice(lead.length);
    }
    closeTo(false, false);
    return out;
}
export function toPlainText(value: string, caps: MessageCapabilities, tokens: readonly string[]): string {
    if (!isRich(caps))
        return value;
    return parseMessage(value, caps, tokens)
        .map(n => (n.kind === 'token' ? `{${n.key}}` : n.href && n.href !== n.text ? `${n.text} (${n.href})` : n.text))
        .join('');
}
export function normalizeUrl(input: string): string | null {
    const raw = input.trim();
    if (!raw || /\s/.test(raw))
        return null;
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
    try {
        const url = new URL(withScheme);
        if (url.protocol !== 'https:' && url.protocol !== 'http:')
            return null;
        if (!/^[^.]+(\.[^.]+)+$/.test(url.hostname) && url.hostname !== 'localhost')
            return null;
        return withScheme;
    }
    catch {
        return null;
    }
}
export const URL_PATTERN = /\bhttps?:\/\/[^\s<>"]+[^\s<>".,;:!?)'\]]|\b(?:www\.)[^\s<>"]+[^\s<>".,;:!?)'\]]/gi;
export function splitLinks(text: string): {
    text: string;
    link: boolean;
}[] {
    const out: {
        text: string;
        link: boolean;
    }[] = [];
    let last = 0;
    for (const m of text.matchAll(URL_PATTERN)) {
        if (m.index! > last)
            out.push({ text: text.slice(last, m.index), link: false });
        out.push({ text: m[0], link: true });
        last = m.index! + m[0].length;
    }
    if (last < text.length)
        out.push({ text: text.slice(last), link: false });
    return out;
}
