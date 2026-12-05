import { animate, type AnimationPlaybackControlsWithThen, type Transition } from 'framer-motion';
import { GLIDE, MORPH_FADE_SHARE, SHELL_EDGE_PX, SHELL_RADIUS_PX, SPRING } from './motion';
export interface MorphHandle {
    stop: () => void;
    freeze: () => void;
}
export interface ViewportBox {
    left: number;
    top: number;
    width: number;
    height: number;
}
const fmt = (value: number) => (Math.round(value * 100) / 100).toString();
function roundedRect(x: number, y: number, w: number, h: number, r: number) {
    const k = Math.max(0, Math.min(r, w / 2, h / 2));
    const [X, Y, R, B] = [x, y, x + w, y + h].map(fmt);
    const [xk, rk, yk, bk, kk] = [x + k, x + w - k, y + k, y + h - k, k].map(fmt);
    return (`M${xk} ${Y}H${rk}A${kk} ${kk} 0 0 1 ${R} ${yk}V${bk}A${kk} ${kk} 0 0 1 ${rk} ${B}` +
        `H${xk}A${kk} ${kk} 0 0 1 ${X} ${bk}V${yk}A${kk} ${kk} 0 0 1 ${xk} ${Y}Z`);
}
export function edgePath(x: number, y: number, w: number, h: number, radius = SHELL_RADIUS_PX, edge = SHELL_EDGE_PX) {
    if (w <= 2 * edge || h <= 2 * edge)
        return `path('${roundedRect(x, y, w, h, radius)}')`;
    return `path(evenodd, '${roundedRect(x, y, w, h, radius)}${roundedRect(x + edge, y + edge, w - 2 * edge, h - 2 * edge, radius - edge)}')`;
}
export interface PicturePoint {
    x: number;
    top: number;
    height: number;
}
export function picturePoint(node: Element | null | undefined): PicturePoint | null {
    const box = node?.getBoundingClientRect();
    if (!box || !box.height)
        return null;
    return { x: box.left + box.width / 2, top: box.top, height: box.height };
}
export interface MorphOptions {
    spring?: Transition;
    fadeIn?: boolean;
    picture?: {
        target: HTMLElement;
        face: HTMLElement;
        from: PicturePoint | null;
    } | null;
    reverse?: boolean;
    startProgress?: number;
    fadeShare?: number;
    radius?: number;
    cropAlign?: 'center' | 'top';
    onDone?: () => void;
}
const ANCHOR = '[data-morph-anchor]';
type Side = 'start' | 'center' | 'end';
function sidesOf(value: string | undefined): [
    Side,
    Side
] {
    const [x = 'center', y = 'center'] = (value ?? '').trim().split(/\s+/);
    const side = (word: string, start: string, end: string): Side => word === start ? 'start' : word === end ? 'end' : 'center';
    return [side(x, 'left', 'right'), side(y, 'top', 'bottom')];
}
const running = new WeakMap<HTMLElement, {
    box: () => ViewportBox;
    picture: () => PicturePoint | null;
    progress: () => number;
    stop: () => void;
}>();
export function visibleBox(node: HTMLElement): ViewportBox {
    const live = running.get(node);
    if (live)
        return live.box();
    const box = node.getBoundingClientRect();
    return { left: box.left, top: box.top, width: box.width, height: box.height };
}
export function morphProgress(node: HTMLElement): number | null {
    return running.get(node)?.progress() ?? null;
}
export function visiblePicture(node: HTMLElement): PicturePoint | null {
    return running.get(node)?.picture() ?? null;
}
export function morphFromBox(node: HTMLElement, from: ViewportBox, options: MorphOptions = {}): MorphHandle | null {
    const spring = options.spring ?? SPRING.smooth;
    const reverse = !!options.reverse;
    const fadeShare = options.fadeShare ?? MORPH_FADE_SHARE;
    const start = reverse ? Math.min(1, Math.max(0, options.startProgress ?? 1)) : 0;
    running.get(node)?.stop();
    clearMorph(node);
    if (!node.offsetWidth || !node.offsetHeight || !from.width || !from.height)
        return null;
    const picture = options.picture?.from ? options.picture : null;
    const pictureFrom = picture?.from ?? null;
    const anchors = Array.from(node.querySelectorAll<HTMLElement>(ANCHOR))
        .filter(el => !picture?.target.contains(el))
        .map(el => ({ el, sides: sidesOf(el.dataset.morphAnchor) }));
    const steered = [...anchors.map(part => part.el), ...(picture ? [picture.target] : [])];
    const style = getComputedStyle(node);
    const ringNode = node.classList.contains('ds-ring') ? node : node.querySelector<HTMLElement>(':scope > [data-media-frame-edge]');
    const ring = ringNode ? getComputedStyle(ringNode, '::before') : null;
    const gradient = ring && ring.backgroundImage !== 'none' ? ring.backgroundImage : null;
    const skin = {
        shadow: style.boxShadow !== 'none' ? style.boxShadow : null,
        edge: gradient ?? (parseFloat(style.borderTopWidth) > 0 ? style.borderTopColor : null),
        edgeWidth: gradient && ring ? parseFloat(ring.paddingTop) || SHELL_EDGE_PX : SHELL_EDGE_PX,
        radius: options.radius ?? (parseFloat(style.borderTopLeftRadius) || SHELL_RADIUS_PX),
    };
    const parent = node.parentElement;
    const layer = (kind: 'shadow' | 'edge') => {
        const span = document.createElement('span');
        span.setAttribute('aria-hidden', 'true');
        span.dataset.morphLayer = kind;
        Object.assign(span.style, {
            position: 'absolute',
            left: '0px',
            top: '0px',
            pointerEvents: 'none',
            zIndex: style.zIndex,
            transformOrigin: '0 0',
            willChange: 'transform, opacity',
        });
        return span;
    };
    const shadow = skin.shadow && parent ? layer('shadow') : null;
    const edge = skin.edge && parent ? layer('edge') : null;
    if (shadow && parent) {
        shadow.style.boxShadow = skin.shadow!;
        shadow.style.setProperty('border-radius', `${skin.radius}px`);
        shadow.style.opacity = '0';
        parent.insertBefore(shadow, node);
        node.style.boxShadow = 'none';
    }
    if (edge && parent) {
        edge.style.background = skin.edge!;
        parent.insertBefore(edge, node.nextSibling);
        if (gradient)
            ringNode?.setAttribute('data-ds-morph-ring-hidden', '');
        else
            node.style.borderColor = 'transparent';
    }
    node.style.transformOrigin = '0 0';
    node.style.willChange = 'transform, clip-path, opacity';
    for (const el of steered) {
        el.style.transformOrigin = '0 0';
        el.style.willChange = 'transform';
    }
    const measure = () => {
        for (const el of [node, ...steered, shadow, edge])
            if (el)
                el.style.transform = '';
        node.style.clipPath = '';
        const W = node.offsetWidth;
        const H = node.offsetHeight;
        const own = node.getBoundingClientRect();
        const k = own.width / W || 1;
        const fw = from.width / k;
        const fh = from.height / k;
        const s0 = Math.max(fw / W, fh / H);
        const lx = (W - fw / s0) / 2;
        const ly = (H - fh / s0) / 2;
        const lt = options.cropAlign === 'top' ? 0 : ly;
        const lb = 2 * ly - lt;
        for (const span of [shadow, edge]) {
            if (!span)
                continue;
            span.style.width = `${W}px`;
            span.style.height = `${H}px`;
        }
        const at = (shadow ?? edge)?.getBoundingClientRect();
        return {
            W,
            H,
            own,
            k,
            s0,
            lx,
            lt,
            lb,
            tx0: (from.left - own.left) / k - lx * s0,
            ty0: (from.top - own.top) / k - lt * s0,
            baseX: at ? (own.left - at.left) / k : 0,
            baseY: at ? (own.top - at.top) / k : 0,
            face: picture ? picturePoint(picture.face) : null,
            target: picture?.target.getBoundingClientRect() ?? null,
            parts: anchors.map(part => ({ ...part, rect: part.el.getBoundingClientRect() })),
        };
    };
    let g = measure();
    let progress = 0;
    let shown: ViewportBox = { ...from };
    let drawn: PicturePoint | null = null;
    const apply = (p: number) => {
        progress = p;
        const { W, H, own, k, s0, lx, lt, lb, tx0, ty0, baseX, baseY } = g;
        const q = 1 - p;
        const c = Math.max(0, q);
        const s = s0 + (1 - s0) * p;
        const ix = lx * c;
        const iy = lt * c;
        const ib = lb * c;
        const tx = tx0 * q;
        const ty = ty0 * q;
        const transform = `translate(${tx}px, ${ty}px) scale(${s})`;
        node.style.transform = transform;
        node.style.clipPath = `inset(${iy}px ${ix}px ${ib}px ${ix}px round ${skin.radius / s}px)`;
        const opacity = options.fadeIn ? Math.min(1, Math.max(0, p / fadeShare)) : 1;
        if (options.fadeIn)
            node.style.opacity = `${opacity}`;
        shown = {
            left: own.left + k * (tx + ix * s),
            top: own.top + k * (ty + iy * s),
            width: k * (W - 2 * ix) * s,
            height: k * (H - iy - ib) * s,
        };
        if (edge) {
            edge.style.transform = `translate(${baseX}px, ${baseY}px) ${transform}`;
            edge.style.clipPath = edgePath(ix, iy, W - 2 * ix, H - iy - ib, skin.radius / s, skin.edgeWidth / s);
            edge.style.opacity = `${opacity}`;
        }
        if (shadow) {
            const sx = ((W - 2 * ix) * s) / W;
            const sy = ((H - iy - ib) * s) / H;
            shadow.style.transform = `translate(${baseX + tx + ix * s}px, ${baseY + ty + iy * s}px) scale(${sx}, ${sy})`;
            shadow.style.opacity = `${Math.min(1, Math.max(0, p)) ** 2 * opacity}`;
        }
        const steer = (el: HTMLElement, corner: {
            left: number;
            top: number;
        }, rest: {
            x: number;
            y: number;
        }, want: {
            x: number;
            y: number;
        }, net: number) => {
            const local = net / s;
            const dx = ((want.x - own.left - k * tx) / s +
                own.left -
                corner.left -
                local * (rest.x - corner.left)) /
                k;
            const dy = ((want.y - own.top - k * ty) / s + own.top - corner.top - local * (rest.y - corner.top)) /
                k;
            el.style.transform = `translate(${dx}px, ${dy}px) scale(${local})`;
        };
        if (picture && pictureFrom && g.face && g.target) {
            const pc = Math.min(1, Math.max(0, p));
            const want = {
                x: pictureFrom.x + (g.face.x - pictureFrom.x) * pc,
                y: pictureFrom.top + (g.face.top - pictureFrom.top) * pc,
            };
            const height = pictureFrom.height + (g.face.height - pictureFrom.height) * pc;
            drawn = { x: want.x, top: want.y, height };
            steer(picture.target, g.target, { x: g.face.x, y: g.face.top }, want, height / g.face.height);
        }
        for (const { el, sides, rect } of g.parts) {
            const along = (side: Side, start: number, size: number, ownStart: number, ownSize: number, at: number, length: number) => side === 'start'
                ? at + (start - ownStart)
                : side === 'end'
                    ? at + length - (ownStart + ownSize - (start + size)) - size
                    : at + length / 2 + (start + size / 2 - (ownStart + ownSize / 2)) - size / 2;
            const want = {
                x: along(sides[0], rect.left, rect.width, own.left, own.width, shown.left, shown.width),
                y: along(sides[1], rect.top, rect.height, own.top, own.height, shown.top, shown.height),
            };
            steer(el, rect, { x: rect.left, y: rect.top }, want, 1);
        }
    };
    apply(start);
    const remeasure = () => {
        g = measure();
        apply(progress);
    };
    window.addEventListener('resize', remeasure);
    window.addEventListener('scroll', remeasure, true);
    const unlisten = () => {
        window.removeEventListener('resize', remeasure);
        window.removeEventListener('scroll', remeasure, true);
    };
    let controls: AnimationPlaybackControlsWithThen | null = null;
    let stopped = false;
    let frame = 0;
    const halt = () => {
        stopped = true;
        cancelAnimationFrame(frame);
        controls?.stop();
        unlisten();
    };
    const finish = () => {
        halt();
        if (running.get(node) === entry)
            running.delete(node);
        clearMorph(node);
        for (const el of steered) {
            el.style.transform = '';
            el.style.transformOrigin = '';
            el.style.willChange = '';
        }
        node.style.opacity = '';
        ringNode?.removeAttribute('data-ds-morph-ring-hidden');
        edge?.remove();
        shadow?.remove();
    };
    const entry = {
        box: () => ({ ...shown }),
        progress: () => progress,
        picture: () => (drawn ? { ...drawn } : null),
        stop: finish,
    };
    running.set(node, entry);
    frame = requestAnimationFrame(() => {
        if (stopped)
            return;
        controls = animate(start, reverse ? 0 : 1, { ...spring, onUpdate: apply });
        void controls.then(() => {
            if (stopped)
                return;
            if (reverse)
                halt();
            else
                finish();
            options.onDone?.();
        });
    });
    return { stop: finish, freeze: halt };
}
export function clearMorph(node: HTMLElement) {
    const live = running.get(node);
    if (live) {
        live.stop();
        return;
    }
    node.style.transform = '';
    node.style.clipPath = '';
    node.style.transformOrigin = '';
    node.style.willChange = '';
    node.style.borderColor = '';
    node.style.boxShadow = '';
    for (const near of [node.previousElementSibling, node.nextElementSibling])
        if (near instanceof HTMLElement && near.dataset.morphLayer)
            near.remove();
}
export function flyCopy(node: HTMLElement, from: ViewportBox, { spring = SPRING.settle, fromRadius = SHELL_RADIUS_PX, onDone }: {
    spring?: Transition;
    fromRadius?: number;
    onDone?: () => void;
} = {}): MorphHandle | null {
    const start = node.getBoundingClientRect();
    if (!start.width || !start.height || !from.width || !from.height)
        return null;
    const copy = node.cloneNode(true) as HTMLElement;
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    for (const el of [copy, ...Array.from(copy.querySelectorAll('[id]'))])
        el.removeAttribute('id');
    const toRadius = parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0;
    Object.assign(copy.style, {
        position: 'fixed', left: '0px', top: '0px', margin: '0px', maxWidth: 'none', boxSizing: 'border-box',
        zIndex: '2147483000', pointerEvents: 'none', willChange: 'transform, width, height', transition: 'none',
    });
    const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
    const pose = (p: number) => {
        const r = node.getBoundingClientRect();
        copy.style.transform = `translate(${fmt(lerp(from.left, r.left, p))}px, ${fmt(lerp(from.top, r.top, p))}px)`;
        copy.style.width = `${fmt(lerp(from.width, r.width, p))}px`;
        copy.style.height = `${fmt(lerp(from.height, r.height, p))}px`;
        copy.style.borderRadius = `${fmt(lerp(fromRadius, Math.min(toRadius, r.height / 2), p))}px`;
    };
    pose(0);
    document.body.appendChild(copy);
    const opacity = node.style.opacity;
    node.style.opacity = '0';
    let done = false;
    const finish = () => {
        if (done)
            return;
        done = true;
        copy.remove();
        node.style.opacity = opacity;
    };
    const controls = animate(0, 1, { ...spring, onUpdate: pose, onComplete: () => { finish(); onDone?.(); } });
    return {
        stop: () => { controls.stop(); finish(); },
        freeze: () => controls.stop(),
    };
}
export function glideFrom(node: HTMLElement, from: ViewportBox, { transition = GLIDE, fromRadius, unclip = [], onDone }: {
    transition?: Transition;
    fromRadius?: number;
    unclip?: HTMLElement[];
    onDone?: () => void;
} = {}): MorphHandle | null {
    const rest = node.getBoundingClientRect();
    if (!rest.width || !rest.height || !from.width || !from.height)
        return null;
    const dx = from.left - rest.left;
    const dy = from.top - rest.top;
    const right = Math.max(0, rest.width - from.width);
    const bottom = Math.max(0, rest.height - from.height);
    const toRadius = parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0;
    const startRadius = fromRadius ?? Math.min(from.height / 2, toRadius);
    const saved = unclip.map(el => ({ el, overflow: el.style.overflow }));
    for (const { el } of saved)
        el.style.overflow = 'visible';
    const RING = 2;
    const pose = (p: number) => {
        const q = 1 - p;
        node.style.transform = `translate(${fmt(dx * q)}px, ${fmt(dy * q)}px)`;
        node.style.clipPath = `inset(${-RING}px ${fmt(right * q - RING)}px ${fmt(bottom * q - RING)}px ${-RING}px round ${fmt(startRadius + (toRadius - startRadius) * p + RING)}px)`;
    };
    const transition0 = node.style.transition;
    node.style.transition = 'none';
    node.style.willChange = 'transform, clip-path';
    pose(0);
    let controls: AnimationPlaybackControlsWithThen | null = null;
    let done = false;
    const finish = () => {
        if (done)
            return;
        done = true;
        node.style.transform = '';
        node.style.clipPath = '';
        node.style.willChange = '';
        node.style.transition = transition0;
        for (const { el, overflow } of saved)
            el.style.overflow = overflow;
    };
    let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
            controls = animate(0, 1, { ...transition, onUpdate: pose, onComplete: () => { finish(); onDone?.(); } });
        });
    });
    return {
        stop: () => { cancelAnimationFrame(frame); controls?.stop(); finish(); },
        freeze: () => { cancelAnimationFrame(frame); controls?.stop(); },
    };
}
