'use client';

import type { ComponentPropsWithRef, ReactNode } from 'react';
import { useAiButton } from '@/components/ui/aiShell';
import type { AiHint } from '@/lib/ai';
import { cn } from '@/lib/utils/tailwindMerge';
import { aiAnchor, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { SURFACE_CLASS, SurfaceProvider } from '../foundations/surface';

interface MediaContent {
  /** A caller-owned image, video, or live preview. Fills the frame behind the controls. */
  media?: ReactNode;
  /** A visible selection ring that does not resize the card. The caller supplies the ARIA state. */
  selected?: boolean;
  /**
   * `surface` (default) the card's own fill; `matte` an empty media slot, white in light mode and
   * black in dark; `black` black in both themes, for a letterboxed video or preview.
   */
  background?: 'surface' | 'matte' | 'black';
  /** `inset` is for a framed tile sitting inside a tray; `nested` (the container's own radius, 24px in a window) for a frame 8px inside a window-cornered container (an editor's canvas; the owner wants it to match the outer corners, 2026-12-02); `window` for a card filling the app body (its corners follow `--app-body-radius`). */
  radius?: 'default' | 'inset' | 'nested' | 'window';
}

export type MediaFrameProps = MediaContent & (
  | ({ as?: 'div' } & ComponentPropsWithRef<'div'>)
  | ({ as: 'button'; ai?: AiHint } & ComponentPropsWithRef<'button'>)
);

/** A full-bleed media surface. A pressable frame is the button itself, not a nested hit target. */
export function MediaFrame(props: MediaFrameProps) {
  const clickable = props.as === 'button';
  const appearance = cn(SURFACE_CLASS.panel.replace('ds-ring', ''), 'isolate min-w-0 overflow-clip', clickable && 'text-start focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-shades-base disabled:cursor-not-allowed', props.background === 'black' && 'bg-generic-black', props.background === 'matte' && 'bg-generic-white dark:bg-generic-black', props.radius === 'inset' ? 'rounded-[var(--ds-radius-2xl)] [box-shadow:var(--sys-shadow-control)]' : props.radius === 'nested' ? 'rounded-[var(--app-body-radius,24px)] [box-shadow:var(--sys-shadow-control)]' : '[box-shadow:var(--sys-shadow-media)]', props.radius === 'window' && 'rounded-[var(--app-body-radius,32px)]', props.className);
  const Media = clickable ? 'span' : 'div';
  const content = <SurfaceProvider level={1}>
    {props.media != null && <Media className="absolute inset-0 block" data-media-frame-content="">{props.media}</Media>}
    {props.children}
    <span data-media-frame-edge="" aria-hidden="true" className="ds-ring pointer-events-none absolute inset-0 z-10 rounded-[inherit]" />
    {props.selected && <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] ring-2 ring-inset ring-primary-shades-base" />}
  </SurfaceProvider>;
  if (props.as === 'button') return <MediaFrameButton {...props} className={appearance}>{content}</MediaFrameButton>;
  const { as: _as, media: _media, selected: _selected, background: _background, radius: _radius, children: _children, className: _className, ...dom } = props;
  return <div data-ds-component="MediaFrame" data-ds-layer="card" className={appearance} {...dom}>{content}</div>;
}

function MediaFrameButton({ as: _as, media: _media, selected: _selected, background: _background, radius: _radius, ai, ref, children, type = 'button', ...props }: Extract<MediaFrameProps, { as: 'button' }>) {
  const hint = useAiButton<HTMLButtonElement>({ ai: ai ?? false, ariaLabel: props['aria-label'], title: props.title, disabled: props.disabled });
  return <button {...props} {...aiAnchor(hint.props)} onFocus={withAiFocus(props.onFocus, hint.props)} ref={useMergedRef(ref, hint.ref)} type={type} data-ds-component="MediaFrame" data-ds-layer="card">
    {children}
  </button>;
}
