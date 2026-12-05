'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject, } from 'react';
import { animate, cancelFrame, frame, motion, useMotionValue, usePresence, useReducedMotion, useTransform, type AnimationPlaybackControlsWithThen, type MotionValue, } from 'framer-motion';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils/tailwindMerge';
import { PH_NO_CAPTURE } from '@/lib/analytics/privacy';
import { buildOutBlocks } from './BuildOut';
import { edgePath } from './boxMorph';
import { CLOSE_TIMING, OPEN_TIMING, REDUCED_FADE, SHADOW_IN, SHADOW_OUT, SHELL_MIN_PX, SHELL_RADIUS_PX, SLOT_OUT, SLOT_TRAVEL_PX, SPRING, slotDelay, } from './motion';
import { CloseButton, TitlePill } from './SurfaceButton';
type Geometry = {
    size: {
        w: number;
        h: number;
    };
    clip: {
        top: number;
        right: number;
        bottom: number;
        left: number;
    };
    shift: {
        x: number;
        y: number;
    };
    origin: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
    icon: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
    title: {
        x: number;
        y: number;
        w: number;
    };
    toOrigin: {
        x: number;
        y: number;
    };
    toTitle: {
        x: number;
        y: number;
    };
    titleScale: number;
};
const px = (value: number) => Math.max(0, value);
const HEADER_BLUR = 'blur(6px)';
const HEADER_MASK = 'linear-gradient(to top, transparent, black 60%)';
export function Unfold({ origin, iconOrigin, icon, title, titlePrivate = false, closeLabel, onClose, closeDisabled = false, modal = false, bounds, material = 'tray', label, footer, island, headerBlur = false, className, contentClassName, children, }: {
    origin: () => HTMLElement | null;
    iconOrigin?: RefObject<HTMLElement | null>;
    icon: IconDefinition;
    title: ReactNode;
    titlePrivate?: boolean;
    closeLabel?: string;
    onClose?: () => void;
    closeDisabled?: boolean;
    modal?: boolean;
    bounds?: () => {
        left: number;
        top: number;
        right: number;
        bottom: number;
    } | null;
    material?: 'tray' | 'column';
    label?: string;
    footer?: ReactNode;
    island?: ReactNode;
    headerBlur?: boolean;
    className?: string;
    contentClassName?: string;
    children: ReactNode;
}) {
    const reduced = useReducedMotion() ?? false;
    const [isPresent, safeToRemove] = usePresence();
    const box = useRef<HTMLDivElement>(null);
    const shell = useRef<HTMLDivElement>(null);
    const header = useRef<HTMLDivElement>(null);
    const titleIcon = useRef<HTMLSpanElement>(null);
    const glyph = useRef<HTMLSpanElement>(null);
    const cloneHost = useRef<HTMLDivElement>(null);
    const originNode = useRef<HTMLElement | null>(null);
    const findOrigin = useRef(origin);
    const findBounds = useRef(bounds);
    const findIcon = useRef(iconOrigin);
    useLayoutEffect(() => {
        findOrigin.current = origin;
        findBounds.current = bounds;
        findIcon.current = iconOrigin;
    });
    const flyerOf = (trigger: HTMLElement | null): HTMLElement | null => {
        const icon = findIcon.current?.current;
        return icon && icon.isConnected ? icon : trigger;
    };
    const runs = useRef<AnimationPlaybackControlsWithThen[]>([]);
    const generation = useRef(0);
    const size = useRef({ w: 0, h: 0 });
    const top = useMotionValue(0);
    const right = useMotionValue(0);
    const bottom = useMotionValue(0);
    const left = useMotionValue(0);
    const clipOn = useMotionValue(0);
    const shiftX = useMotionValue(0);
    const shiftY = useMotionValue(0);
    const shellOpacity = useMotionValue(0);
    const shadowOpacity = useMotionValue(0);
    const insets = [top, right, bottom, left, clipOn] as MotionValue<number>[];
    const clipPath = useTransform(insets, ([t, r, b, l, on]: number[]) => on ? `inset(${px(t)}px ${px(r)}px ${px(b)}px ${px(l)}px round ${SHELL_RADIUS_PX}px)` : 'none');
    const edgeClip = useTransform(insets, ([t, r, b, l, on]: number[]) => {
        const { w, h } = size.current;
        return on && w && h ? edgePath(px(l), px(t), w - px(l) - px(r), h - px(t) - px(b)) : 'none';
    });
    const edgeVisibility = useTransform(clipOn, on => (on ? 'visible' : 'hidden'));
    const glyphX = useMotionValue(0);
    const glyphY = useMotionValue(0);
    const glyphOpacity = useMotionValue(0);
    const cloneX = useMotionValue(0);
    const cloneY = useMotionValue(0);
    const cloneScale = useMotionValue(1);
    const cloneOpacity = useMotionValue(0);
    const startFrame = useRef(0);
    const turn = useRef<(() => void) | null>(null);
    const stop = () => {
        cancelAnimationFrame(startFrame.current);
        if (turn.current)
            cancelFrame(turn.current);
        turn.current = null;
        runs.current.forEach(run => run.stop());
        runs.current = [];
    };
    const run = (controls: AnimationPlaybackControlsWithThen) => {
        runs.current.push(controls);
        return controls;
    };
    const setMoving = (moving: boolean) => {
        clipOn.jump(moving ? 1 : 0);
        const node = shell.current;
        if (!node)
            return;
        node.style.borderColor = moving ? 'transparent' : '';
        node.style.willChange = moving ? 'transform, opacity, clip-path' : '';
    };
    const measure = useCallback((): Geometry | null => {
        const host = box.current;
        const from = originNode.current;
        const target = titleIcon.current;
        if (!host || !from || !target || !from.isConnected)
            return null;
        const hostRect = host.getBoundingClientRect();
        const k = hostRect.width / (host.offsetWidth || 1) || 1;
        const W = host.offsetWidth;
        const H = host.offsetHeight;
        const o = from.getBoundingClientRect();
        if (!o.width || !o.height || !W || !H)
            return null;
        const ox = (o.left - hostRect.left) / k;
        const oy = (o.top - hostRect.top) / k;
        const ow = o.width / k;
        const oh = o.height / k;
        const flyer = flyerOf(from);
        const f = flyer && flyer !== from ? flyer.getBoundingClientRect() : o;
        const ix = (f.left - hostRect.left) / k;
        const iy = (f.top - hostRect.top) / k;
        const iw = f.width / k || ow;
        const ih = f.height / k || oh;
        const cw = Math.min(Math.max(ow, SHELL_MIN_PX), W);
        const ch = Math.min(Math.max(oh, SHELL_MIN_PX), H);
        let cx = ox + ow / 2 - cw / 2;
        let cy = oy + oh / 2 - ch / 2;
        const limit = findBounds.current?.();
        const minX = Math.max(0, limit?.left ?? 0);
        const minY = Math.max(0, limit?.top ?? 0);
        const maxX = Math.min(window.innerWidth, limit?.right ?? Infinity);
        const maxY = Math.min(window.innerHeight, limit?.bottom ?? Infinity);
        const vx = (minX - hostRect.left) / k;
        const vy = (minY - hostRect.top) / k;
        cx = Math.max(vx, Math.min(cx, vx + (maxX - minX) / k - cw));
        cy = Math.max(vy, Math.min(cy, vy + (maxY - minY) / k - ch));
        const dx = cx < 0 ? cx : cx + cw > W ? cx + cw - W : 0;
        const dy = cy < 0 ? cy : cy + ch > H ? cy + ch - H : 0;
        cx -= dx;
        cy -= dy;
        const t = target.getBoundingClientRect();
        const tx = (t.left - hostRect.left) / k - shiftX.get();
        const ty = (t.top - hostRect.top) / k - shiftY.get();
        const tw = t.width / k;
        const toOrigin = { x: ix + iw / 2 - (tx + tw / 2), y: iy + ih / 2 - (ty + tw / 2) };
        return {
            size: { w: W, h: H },
            clip: { top: cy, left: cx, right: W - cx - cw, bottom: H - cy - ch },
            shift: { x: dx, y: dy },
            origin: { x: ox, y: oy, w: ow, h: oh },
            icon: { x: ix, y: iy, w: iw, h: ih },
            title: { x: tx, y: ty, w: tw },
            toOrigin,
            toTitle: { x: -toOrigin.x, y: -toOrigin.y },
            titleScale: tw / Math.max(iw, ih),
        };
    }, [shiftX, shiftY]);
    const slots = () => {
        const root = shell.current;
        if (!root)
            return [];
        const items = buildOutBlocks(root.querySelector('[data-layer="panel-content"]'));
        const foot = root.querySelector<HTMLElement>('[data-layer="panel-footer"]');
        if (foot)
            items.push(foot);
        for (const node of items)
            node.dataset.unfoldSlotted = '';
        return items;
    };
    const dressClone = (from: HTMLElement, geometry: Geometry) => {
        const host = cloneHost.current;
        if (!host)
            return;
        const flyer = flyerOf(from) ?? from;
        const copy = flyer.cloneNode(true) as HTMLElement;
        copy.inert = true;
        copy.removeAttribute('id');
        copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
        copy.style.opacity = '';
        copy.style.margin = '0';
        if (flyer !== from) {
            const look = getComputedStyle(flyer);
            copy.style.color = look.color;
            copy.style.fontSize = look.fontSize;
            copy.style.width = '100%';
            copy.style.height = '100%';
        }
        host.replaceChildren(copy);
        host.style.left = `${geometry.icon.x}px`;
        host.style.top = `${geometry.icon.y}px`;
        host.style.width = `${geometry.icon.w}px`;
        host.style.height = `${geometry.icon.h}px`;
        if (glyph.current) {
            glyph.current.style.left = `${geometry.title.x}px`;
            glyph.current.style.top = `${geometry.title.y}px`;
        }
    };
    useLayoutEffect(() => {
        originNode.current = findOrigin.current();
        shell.current?.focus({ preventScroll: true });
        const items = slots();
        const geometry = reduced ? null : measure();
        if (!geometry) {
            shellOpacity.jump(0);
            shadowOpacity.jump(0);
            run(animate(shellOpacity, 1, REDUCED_FADE));
            run(animate(shadowOpacity, 1, REDUCED_FADE));
            return () => stop();
        }
        const from = originNode.current!;
        size.current = geometry.size;
        dressClone(from, geometry);
        (flyerOf(from) ?? from).style.opacity = '0';
        if (titleIcon.current)
            titleIcon.current.style.opacity = '0';
        top.jump(geometry.clip.top);
        right.jump(geometry.clip.right);
        bottom.jump(geometry.clip.bottom);
        left.jump(geometry.clip.left);
        shiftX.jump(geometry.shift.x);
        shiftY.jump(geometry.shift.y);
        shellOpacity.jump(0);
        shadowOpacity.jump(0);
        glyphX.jump(geometry.toOrigin.x);
        glyphY.jump(geometry.toOrigin.y);
        glyphOpacity.jump(0);
        cloneX.jump(0);
        cloneY.jump(0);
        cloneScale.jump(1);
        cloneOpacity.jump(1);
        setMoving(true);
        const headerNode = header.current;
        if (headerNode) {
            headerNode.style.opacity = '0';
            headerNode.style.transform = `translateY(${-SLOT_TRAVEL_PX}px)`;
        }
        items.forEach(node => {
            node.style.opacity = '0';
            node.style.transform = `translateY(${SLOT_TRAVEL_PX}px)`;
        });
        startFrame.current = requestAnimationFrame(() => openFrom(geometry, items));
        return () => stop();
    }, []);
    function openFrom(geometry: Geometry, items: HTMLElement[], fresh = true) {
        const mine = ++generation.current;
        setMoving(true);
        run(animate(cloneX, geometry.toTitle.x, SPRING.bouncy));
        run(animate(cloneY, geometry.toTitle.y, SPRING.bouncy));
        run(animate(cloneScale, geometry.titleScale, SPRING.bouncy));
        run(animate(cloneOpacity, 0, OPEN_TIMING.handover));
        run(animate(glyphOpacity, 1, OPEN_TIMING.handover));
        run(animate(glyphX, 0, SPRING.bouncy));
        const flight = run(animate(glyphY, 0, SPRING.bouncy));
        const shellDelay = fresh ? OPEN_TIMING.shell : 0;
        const shellMove = { ...SPRING.smooth, delay: shellDelay };
        run(animate(shellOpacity, 1, { duration: OPEN_TIMING.shellFade, delay: shellDelay }));
        const grown = Promise.all([top, right, bottom, left, shiftX, shiftY].map(value => run(animate(value, 0, shellMove))));
        void grown.then(() => {
            if (generation.current !== mine)
                return;
            setMoving(false);
            run(animate(shadowOpacity, 1, SHADOW_IN));
        });
        const headerIn = header.current
            ? run(animate(header.current, fresh ? { opacity: [0, 1], y: [-SLOT_TRAVEL_PX, 0] } : { opacity: 1, y: 0 }, { ...SPRING.snappy, delay: OPEN_TIMING.header }))
            : Promise.resolve();
        void Promise.all([flight, headerIn]).then(() => {
            if (generation.current !== mine)
                return;
            if (titleIcon.current)
                titleIcon.current.style.opacity = '';
            glyphOpacity.jump(0);
        });
        items.forEach((node, index) => run(animate(node, fresh ? { opacity: [0, 1], y: [SLOT_TRAVEL_PX, 0] } : { opacity: 1, y: 0 }, {
            ...SPRING.smooth,
            delay: slotDelay(index),
        })));
    }
    useEffect(() => {
        if (isPresent)
            return;
        const mine = ++generation.current;
        const turning = clipOn.get() === 1;
        const close = () => {
            if (generation.current !== mine)
                return;
            stop();
            const items = slots();
            const previous = originNode.current;
            const current = findOrigin.current() ?? previous;
            if (current && current !== previous) {
                if (previous)
                    (flyerOf(previous) ?? previous).style.opacity = '';
                originNode.current = current;
            }
            const from = originNode.current;
            const done = () => {
                if (generation.current !== mine)
                    return;
                if (from)
                    (flyerOf(from) ?? from).style.opacity = '';
                safeToRemove?.();
            };
            if (reduced) {
                run(animate(shadowOpacity, 0, REDUCED_FADE));
                run(animate(shellOpacity, 0, REDUCED_FADE)).then(done);
                return;
            }
            const geometry = measure();
            const out = { ...SLOT_OUT };
            items.forEach(node => run(animate(node, { opacity: 0, y: SLOT_TRAVEL_PX }, out)));
            run(animate(shadowOpacity, 0, SHADOW_OUT));
            if (!geometry || !from) {
                if (header.current)
                    run(animate(header.current, { opacity: 0 }, out));
                run(animate(shellOpacity, 0, { ...REDUCED_FADE, delay: CLOSE_TIMING.shell })).then(done);
                return;
            }
            size.current = geometry.size;
            (flyerOf(from) ?? from).style.opacity = '0';
            const landed = titleIcon.current?.style.opacity !== '0';
            if (landed) {
                dressClone(from, geometry);
                glyphX.jump(0);
                glyphY.jump(0);
                glyphOpacity.jump(1);
                cloneX.jump(geometry.toTitle.x);
                cloneY.jump(geometry.toTitle.y);
                cloneScale.jump(geometry.titleScale);
                cloneOpacity.jump(0);
                if (titleIcon.current)
                    titleIcon.current.style.opacity = '0';
            }
            if (header.current)
                run(animate(header.current, { opacity: 0, y: -SLOT_TRAVEL_PX }, out));
            setMoving(true);
            const shellDelay = turning ? 0 : CLOSE_TIMING.shell;
            const back = { ...SPRING.settle, delay: shellDelay };
            const backPx = { ...back, restDelta: 0.5, restSpeed: 20 };
            const handover = {
                duration: CLOSE_TIMING.handover.duration,
                delay: shellDelay + CLOSE_TIMING.handover.delay,
            };
            void Promise.all([
                run(animate(top, geometry.clip.top, backPx)),
                run(animate(right, geometry.clip.right, backPx)),
                run(animate(bottom, geometry.clip.bottom, backPx)),
                run(animate(left, geometry.clip.left, backPx)),
                run(animate(shiftX, geometry.shift.x, backPx)),
                run(animate(shiftY, geometry.shift.y, backPx)),
                run(animate(shellOpacity, 0, {
                    ...CLOSE_TIMING.shellFade,
                    delay: CLOSE_TIMING.shellFade.delay - CLOSE_TIMING.shell + shellDelay,
                })),
                run(animate(glyphX, geometry.toOrigin.x, backPx)),
                run(animate(glyphY, geometry.toOrigin.y, backPx)),
                run(animate(glyphOpacity, 0, handover)),
                run(animate(cloneX, 0, backPx)),
                run(animate(cloneY, 0, backPx)),
                run(animate(cloneScale, 1, back)),
                run(animate(cloneOpacity, 1, handover)),
            ]).then(done);
        };
        if (turning && !reduced) {
            turn.current = close;
            frame.update(close);
        }
        else
            close();
    }, [isPresent]);
    const wasPresent = useRef(isPresent);
    useEffect(() => {
        const returning = !wasPresent.current && isPresent;
        wasPresent.current = isPresent;
        if (!returning)
            return;
        const mine = generation.current;
        const reopen = () => {
            if (generation.current !== mine)
                return;
            stop();
            const geometry = measure();
            if (!geometry || reduced) {
                ++generation.current;
                setMoving(false);
                run(animate(shellOpacity, 1, REDUCED_FADE));
                run(animate(shadowOpacity, 1, REDUCED_FADE));
                run(animate(cloneOpacity, 0, REDUCED_FADE));
                run(animate(glyphOpacity, 0, REDUCED_FADE));
                if (titleIcon.current)
                    titleIcon.current.style.opacity = '';
                slots().forEach(node => run(animate(node, { opacity: 1, y: 0 }, REDUCED_FADE)));
                if (header.current)
                    run(animate(header.current, { opacity: 1, y: 0 }, REDUCED_FADE));
                return;
            }
            const trigger = flyerOf(originNode.current);
            if (trigger)
                trigger.style.opacity = '0';
            openFrom(geometry, slots(), false);
        };
        turn.current = reopen;
        frame.update(reopen);
    }, [isPresent]);
    useEffect(() => () => {
        const trigger = flyerOf(originNode.current);
        if (trigger)
            trigger.style.opacity = '';
    }, []);
    return (<div ref={box} data-unfold className={cn('relative h-full min-h-0 w-full', className)}>
      
      <motion.div aria-hidden="true" data-layer="panel-shadow" className={cn('pointer-events-none absolute inset-0 rounded-max', material === 'column' ? 'ds-column-shadow' : 'shadow-blur-container')} style={{ opacity: shadowOpacity }}/>
      <motion.div ref={shell} role="dialog" aria-modal={modal} aria-label={label ?? (typeof title === 'string' ? title : undefined)} tabIndex={-1} data-layer="panel" className={cn('ds-tray h-full min-h-0 w-full shadow-none outline-none', material === 'column' && 'ds-tray-column')} style={{ clipPath, x: shiftX, y: shiftY, opacity: shellOpacity }}>
        <div ref={header} data-layer="panel-header" className="ds-panel-header">
          {headerBlur && (<span aria-hidden="true" data-header-blur className="pointer-events-none absolute inset-x-0 -bottom-4 top-0 -z-10" style={{
                backdropFilter: HEADER_BLUR,
                WebkitBackdropFilter: HEADER_BLUR,
                maskImage: HEADER_MASK,
                WebkitMaskImage: HEADER_MASK,
            }}/>)}
          <div className="flex min-w-0">
            <TitlePill icon={icon} iconRef={titleIcon} className={cn('min-w-0', titlePrivate && PH_NO_CAPTURE)}>
              {title}
            </TitlePill>
          </div>
          {closeLabel && onClose && (<CloseButton aria-label={closeLabel} disabled={closeDisabled} onClick={() => {
                if (!closeDisabled)
                    onClose();
            }}/>)}
        </div>
        <div data-layer="panel-content" className={cn('ds-panel-content', footer && 'pb-4', contentClassName)}>
          {children}
        </div>
        {footer && (<div data-layer="panel-footer" className="ds-panel-footer">
            {footer}
          </div>)}
        {island}
      </motion.div>
      
      <motion.div aria-hidden="true" data-layer="panel-edge" className="pointer-events-none absolute inset-0" style={{
            clipPath: edgeClip,
            visibility: edgeVisibility,
            x: shiftX,
            y: shiftY,
            opacity: shellOpacity,
            background: 'var(--layer-edge-stroke)',
        }}/>
      
      <motion.div ref={cloneHost} aria-hidden="true" className="pointer-events-none absolute flex items-center justify-center" style={{ x: cloneX, y: cloneY, scale: cloneScale, opacity: cloneOpacity }}/>
      <motion.span ref={glyph} aria-hidden="true" className="ds-icon-20 ds-glyph-gray pointer-events-none absolute" style={{ x: glyphX, y: glyphY, opacity: glyphOpacity }}>
        <FontAwesomeIcon icon={icon}/>
      </motion.span>
    </div>);
}
