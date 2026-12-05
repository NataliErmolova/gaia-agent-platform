'use client';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { FooterBand } from '../Layer/Layer';
import { Layover, type LayerSpec } from '../Layover/Layover';
import { ScrollContainer } from '../ScrollContainer/ScrollContainer';
export interface SettingsPanelProps {
    layer: LayerSpec | null;
    head?: ReactNode;
    children: ReactNode;
    footer?: ReactNode;
    closeOnScrim?: boolean;
    trapFocus?: boolean;
    onExitComplete?: () => void;
    className?: string;
    [key: `data-${string}`]: string | boolean | undefined;
}
export function SettingsPanel({ layer, head, children, footer, closeOnScrim = false, trapFocus, onExitComplete, className, ...rest }: SettingsPanelProps) {
    return (<Layover layer={layer} contentSurface="tinted" behind="fade" closeOnScrim={closeOnScrim} trapFocus={trapFocus} onExitComplete={onExitComplete} className={cn('min-h-0', className)}>
      <div data-ds-component="SettingsPanel" {...rest} className="flex h-full min-h-0 flex-col">
        <ScrollContainer surface="none" radius="none" padding="md" gap="sm" className="min-h-0 flex-1">
          
          {head && <div data-settings-head="" className="relative z-10 flex min-w-0 shrink-0 flex-col gap-2">{head}</div>}
          {children}
        </ScrollContainer>
        {footer && <FooterBand surface="none">{footer}</FooterBand>}
      </div>
    </Layover>);
}
