'use client';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { useAiButton } from '@/components/ui/aiShell';
import type { AiHint } from '@/lib/ai';
import { cn } from '@/lib/utils/tailwindMerge';
import { aiAnchor, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { SURFACE_CLASS, SurfaceProvider } from '../foundations/surface';
interface MediaContent {
    media?: ReactNode;
    selected?: boolean;
    background?: 'surface' | 'matte' | 'black';
    radius?: 'default' | 'inset' | 'nested' | 'window';
}
export type MediaFrameProps = MediaContent & (({
    as?: 'div';
} & ComponentPropsWithRef<'div'>) | ({
    as: 'button';
    ai?: AiHint;
} & ComponentPropsWithRef<'button'>));
export function MediaFrame(props: MediaFrameProps) {
    const clickable = props.as === 'button';
    const appearance = cn(SURFACE_CLASS.panel.replace('ds-ring', ''), 'isolate min-w-0 overflow-clip', clickable && 'text-start focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-shades-base disabled:cursor-not-allowed', props.background === 'black' && 'bg-generic-black', props.background === 'matte' && 'bg-generic-white dark:bg-generic-black', props.radius === 'inset' ? 'rounded-[var(--ds-radius-2xl)] [box-shadow:var(--sys-shadow-control)]' : props.radius === 'nested' ? 'rounded-[var(--app-body-radius,24px)] [box-shadow:var(--sys-shadow-control)]' : '[box-shadow:var(--sys-shadow-media)]', props.radius === 'window' && 'rounded-[var(--app-body-radius,32px)]', props.className);
    const Media = clickable ? 'span' : 'div';
    const content = <SurfaceProvider level={1}>
    {props.media != null && <Media className="absolute inset-0 block" data-media-frame-content="">{props.media}</Media>}
    {props.children}
    <span data-media-frame-edge="" aria-hidden="true" className="ds-ring pointer-events-none absolute inset-0 z-10 rounded-[inherit]"/>
    {props.selected && <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] ring-2 ring-inset ring-primary-shades-base"/>}
  </SurfaceProvider>;
    if (props.as === 'button')
        return <MediaFrameButton {...props} className={appearance}>{content}</MediaFrameButton>;
    const { as: _as, media: _media, selected: _selected, background: _background, radius: _radius, children: _children, className: _className, ...dom } = props;
    return <div data-ds-component="MediaFrame" data-ds-layer="card" className={appearance} {...dom}>{content}</div>;
}
function MediaFrameButton({ as: _as, media: _media, selected: _selected, background: _background, radius: _radius, ai, ref, children, type = 'button', ...props }: Extract<MediaFrameProps, {
    as: 'button';
}>) {
    const hint = useAiButton<HTMLButtonElement>({ ai: ai ?? false, ariaLabel: props['aria-label'], title: props.title, disabled: props.disabled });
    return <button {...props} {...aiAnchor(hint.props)} onFocus={withAiFocus(props.onFocus, hint.props)} ref={useMergedRef(ref, hint.ref)} type={type} data-ds-component="MediaFrame" data-ds-layer="card">
    {children}
  </button>;
}
