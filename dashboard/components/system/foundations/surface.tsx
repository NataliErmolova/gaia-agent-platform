'use client';
import '../tokens/tokens.css';
import '../tokens/semantic.css';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
export type SurfaceLevel = 0 | 1 | 2 | 3;
export interface SurfaceValue {
    level: SurfaceLevel;
    inverted: boolean;
    auto: boolean;
}
const ROOT: SurfaceValue = { level: 0, inverted: false, auto: false };
export const SurfaceContext = createContext<SurfaceValue>(ROOT);
export function useSurface(): SurfaceValue {
    return useContext(SurfaceContext);
}
export function nextLevel(level: SurfaceLevel): SurfaceLevel {
    return (level >= 3 ? 3 : level + 1) as SurfaceLevel;
}
export const SURFACE_FILL: Record<SurfaceLevel, string> = {
    0: 'bg-bg-solid-base',
    1: 'bg-bg-solid-primary',
    2: 'bg-bg-opacity-base-tertiary',
    3: 'bg-bg-solid-primary',
};
export const SURFACE_CLASS = {
    ground: 'bg-bg-solid-base',
    panel: 'relative rounded-4xl ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-raised)]',
    well: 'relative rounded-3xl ds-ring bg-[var(--sys-well-fill)] [box-shadow:var(--sys-shadow-card)]',
    container: 'relative rounded-[var(--ds-radius-6xl)] ds-ring bg-[var(--sys-field-list-fill)] [box-shadow:var(--sys-shadow-card)]',
    row: 'rounded-[20px] bg-bg-solid-primary',
} as const;
export type SurfaceRole = keyof typeof SURFACE_CLASS;
export const LEVEL_ROLE: Record<SurfaceLevel, SurfaceRole> = { 0: 'ground', 1: 'panel', 2: 'container', 3: 'row' };
export function invertedAttr(inverted: boolean | undefined): {
    'data-ds-inverted'?: 'true' | 'false';
} {
    return inverted === undefined ? {} : { 'data-ds-inverted': inverted ? 'true' : 'false' };
}
export function SurfaceProvider({ level, inverted, auto, children }: {
    level?: SurfaceLevel;
    inverted?: boolean;
    auto?: boolean;
    children: ReactNode;
}) {
    const parent = useSurface();
    const nextLevelValue = level ?? parent.level;
    const nextInverted = inverted ?? parent.inverted;
    const nextAuto = auto ?? parent.auto;
    const value = useMemo<SurfaceValue>(() => ({ level: nextLevelValue, inverted: nextInverted, auto: nextAuto }), [nextLevelValue, nextInverted, nextAuto]);
    return <SurfaceContext.Provider value={value}>{children}</SurfaceContext.Provider>;
}
export interface SurfaceScopeProps {
    level?: SurfaceLevel;
    inverted?: boolean;
    children: ReactNode;
}
export function SurfaceScope({ level, inverted, children }: SurfaceScopeProps) {
    const provided = (<SurfaceProvider level={level} inverted={inverted} auto>
      {children}
    </SurfaceProvider>);
    if (inverted === undefined)
        return provided;
    return (<div data-ds-surface-scope="" {...invertedAttr(inverted)} style={{ display: 'contents' }}>
      {provided}
    </div>);
}
