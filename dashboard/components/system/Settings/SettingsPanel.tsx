'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { FooterBand } from '../Layer/Layer';
import { Layover, type LayerSpec } from '../Layover/Layover';
import { ScrollContainer } from '../ScrollContainer/ScrollContainer';

/*
  SettingsPanel: an app's settings column, the layout people learn once. From the top:
    head      the card at the top of the container (what the settings are for: an agent's profile
              card); it usually opens the first panel itself
    sections  the section rows under it (RowButton: icon disc, title, one line, chevron); head and
              rows scroll together inside the container's edge
    footer    an optional action floating at the foot of the container (go live, publish)
  A section opens over the container (it is the Layover): the container steps back and the section's
  LayerPanel slides up inside its box. Closing is the reverse. This is the Layover rule everywhere: a
  layer covers the container it opens from.

  No entrance motion of its own: how the head and rows arrive (a card that flies in, rows that unfold)
  is each app's, so the app passes them already animated.
*/

export interface SettingsPanelProps {
  /** The section open over the column (a LayerPanel), or null. */
  layer: LayerSpec | null;
  /** The card at the top of the container, above the section rows. */
  head?: ReactNode;
  /** The section rows (RowButtons). */
  children: ReactNode;
  /** An action floating at the foot of the sections' container. */
  footer?: ReactNode;
  /** false: a press on the column behind an open section doesn't close it (sections with Save / Discard). */
  closeOnScrim?: boolean;
  /** Keeps the keyboard in the open section. */
  trapFocus?: boolean;
  onExitComplete?: () => void;
  /** Placement only. */
  className?: string;
  [key: `data-${string}`]: string | boolean | undefined;
}

export function SettingsPanel({ layer, head, children, footer, closeOnScrim = false, trapFocus, onExitComplete, className, ...rest }: SettingsPanelProps) {
  return (
    // The container is the Layover: the window's translucent shell, its edge and shadow.
    <Layover layer={layer} contentSurface="tinted" behind="fade" closeOnScrim={closeOnScrim} trapFocus={trapFocus}
      onExitComplete={onExitComplete} className={cn('min-h-0', className)}>
      <div data-ds-component="SettingsPanel" {...rest} className="flex h-full min-h-0 flex-col">
        <ScrollContainer surface="none" radius="none" padding="md" gap="sm" className="min-h-0 flex-1">
          {/* Above the rows (z-10), so rows that unfold from under it pass behind it. */}
          {head && <div data-settings-head="" className="relative z-10 flex min-w-0 shrink-0 flex-col gap-2">{head}</div>}
          {children}
        </ScrollContainer>
        {footer && <FooterBand surface="none">{footer}</FooterBand>}
      </div>
    </Layover>
  );
}
