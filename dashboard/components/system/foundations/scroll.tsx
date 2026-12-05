'use client';
import { createContext, useContext, type ReactNode } from 'react';
export const ScrollOwnerContext = createContext(false);
export function useScrollOwner(): boolean {
    return useContext(ScrollOwnerContext);
}
export function ScrollOwner({ children, owns = true }: {
    children: ReactNode;
    owns?: boolean;
}) {
    return <ScrollOwnerContext.Provider value={owns}>{children}</ScrollOwnerContext.Provider>;
}
export const CHROME_TOP = '--ds-chrome-top';
export const CHROME_BOTTOM = '--ds-chrome-bottom';
export function chromeVars(top?: number, bottom?: number): Record<string, string> {
    const vars: Record<string, string> = {};
    if (top !== undefined)
        vars[CHROME_TOP] = `${top}px`;
    if (bottom !== undefined)
        vars[CHROME_BOTTOM] = `${bottom}px`;
    return vars;
}
