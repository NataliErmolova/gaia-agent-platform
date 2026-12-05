'use client';
import { Children, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { usePresence, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Island } from '../Layer/Layer';
import { MOTION } from '../motion';
import { LayerScope, useLayer } from '../Layers/LayerStack';
import { chromeTop, usePublishChrome } from '../Layers/chrome';
import { Z } from '../Layers/z';
const T = MOTION.spotlight;
const EASE = T.ease;
const EASE_IN = T.easeIn;
export interface SpotlightProps {
    origin: () => HTMLElement | null;
    card: ReactNode;
    onBack: () => void;
    backLabel?: string;
    headerEnd?: ReactNode;
    children: ReactNode;
    className?: string;
}
const BackGlyph = (<svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3.5">
    <path d="M7.5 2.5 4 6l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>);
export function Spotlight({ origin, card, onBack, backLabel = 'Back', headerEnd, children, className }: SpotlightProps) {
    const reduced = useReducedMotion() ?? false;
    const [isPresent, safeToRemove] = usePresence();
    const shell = useRef<HTMLDivElement>(null);
    const backdrop = useRef<HTMLDivElement>(null);
    const header = useRef<HTMLDivElement>(null);
    const cardRef = useRef<HTMLDivElement>(null);
    const body = useRef<HTMLDivElement>(null);
    const row = useRef<HTMLElement | null>(null);
    usePublishChrome(header, 'top');
    const stack = useLayer({ open: isPresent, kind: 'inline', refs: [shell], onDismiss: () => onBack(), dismissOnOutside: false, returnFocus: false });
    const items = () => Array.from(body.current?.querySelectorAll<HTMLElement>(':scope > [data-spotlight-item]') ?? []);
    const fromRow = () => {
        const r = origin();
        const c = cardRef.current;
        if (!r || !c)
            return null;
        const a = r.getBoundingClientRect();
        const b = c.getBoundingClientRect();
        return `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
    };
    useLayoutEffect(() => {
        if (!isPresent)
            return;
        row.current = origin();
        if (row.current)
            row.current.style.visibility = 'hidden';
        for (const layer of [backdrop.current, header.current])
            layer?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? T.reduced : T.fade, easing: 'ease-out', fill: 'backwards' });
        const start = reduced ? null : fromRow();
        if (start)
            cardRef.current?.animate([{ transform: start }, { transform: 'none' }], { duration: T.glide, easing: EASE, fill: 'backwards' });
        else
            cardRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T.cardFade, fill: 'backwards' });
        items().forEach((item, i) => item.animate(reduced ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], {
            duration: reduced ? T.reduced : T.item,
            delay: reduced ? 0 : T.itemDelay + i * T.itemStep,
            easing: EASE,
            fill: 'backwards',
        }));
    }, []);
    useLayoutEffect(() => {
        if (isPresent)
            return;
        let gone = false;
        const done = () => {
            if (gone)
                return;
            gone = true;
            const r = origin() ?? row.current;
            if (r)
                r.style.visibility = '';
            safeToRemove?.();
        };
        if (reduced) {
            const fade = shell.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T.reduced, fill: 'forwards' });
            if (fade)
                void fade.finished.then(done, done);
            else
                done();
            return;
        }
        shell.current?.style.setProperty('pointer-events', 'none');
        const list = items();
        list
            .slice()
            .reverse()
            .forEach((item, i) => item.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-14px)' }], { duration: T.itemOut, delay: i * T.itemOutStep, easing: EASE_IN, fill: 'forwards' }));
        const after = T.backAfter + list.length * T.itemOutStep;
        const end = fromRow();
        const glide = end
            ? cardRef.current?.animate([{ transform: 'none' }, { transform: end }], { duration: T.glideBack, delay: after, easing: EASE, fill: 'forwards' })
            : cardRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T.cardFadeOut, delay: after, fill: 'forwards' });
        for (const layer of [backdrop.current, header.current])
            layer?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T.backdropOut, delay: after + T.backdropOutDelay, easing: 'ease-in', fill: 'forwards' });
        if (glide)
            void glide.finished.then(done, done);
        else
            done();
    }, [isPresent]);
    return (<div ref={shell} data-ds-component="Spotlight" data-unfold-static="" {...stack.layerProps} className={cn('absolute inset-0 flex flex-col rounded-[inherit]', className)} style={{ zIndex: Z.layover }}>
      
      <div ref={backdrop} aria-hidden className="absolute inset-0 rounded-[inherit] bg-bg-solid-base"/>
      <div ref={header} data-chrome-band="top" className="header-backdrop-blur absolute inset-x-0 top-0 flex items-center justify-between gap-2 rounded-t-[inherit] p-4" style={{ zIndex: Z.band }}>
        <Island size="auto">
          <Button intent="white" shape="pill" size="sm" icon={BackGlyph} iconSize={14} aria-label={backLabel} ai={{ label: backLabel, effect: 'view' }} onClick={onBack}/>
        </Island>
        {headerEnd}
      </div>
      
      <div data-scroll-root="" className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4" style={{ paddingTop: chromeTop() }}>
        <div ref={cardRef} className="relative" style={{ zIndex: Z.raised }}>
          {card}
        </div>
        <LayerScope layer={stack}>
        <div ref={body} className="flex flex-col gap-2">
          {Children.toArray(children).map((child, i) => (<div key={i} data-spotlight-item="">
              {child}
            </div>))}
        </div>
        </LayerScope>
      </div>
    </div>);
}
