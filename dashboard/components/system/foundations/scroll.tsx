'use client';

import { createContext, useContext, type ReactNode } from 'react';

/*
  One scroll owner per stack (CONVENTIONS.md section 3).

  `useScrollOwner()` is true when an ancestor already scrolls (a ScrollContainer, a window body, a
  dialog's body). A part that would cap its own height (`maxHeight` + `overflow-auto`) checks it and,
  inside a scroller, grows or folds with "Show more" instead, so there is never a scroll trap.

  Chrome clearance: header bands, toolbars and footer islands that float over a scroll root measure
  themselves and set `--ds-chrome-top` / `--ds-chrome-bottom` on that root (or on an element around
  it). ScrollContainer pads its content by them and resets them to 0 for everything inside, so a nested
  scroller never clears the same chrome twice. Both default to 0 (tokens/semantic.css). Never type a
  clearance number.
*/

export const ScrollOwnerContext = createContext(false);

/** True when an ancestor scrolls: don't add a second scroll area, grow or fold instead. */
export function useScrollOwner(): boolean {
  return useContext(ScrollOwnerContext);
}

/** Marks its children as inside a scroller (for scroll areas that are not a ScrollContainer). */
export function ScrollOwner({ children, owns = true }: { children: ReactNode; owns?: boolean }) {
  return <ScrollOwnerContext.Provider value={owns}>{children}</ScrollOwnerContext.Provider>;
}

/** The chrome clearance variables, for `style` objects (`{ [CHROME_TOP]: '80px' }`). */
export const CHROME_TOP = '--ds-chrome-top';
export const CHROME_BOTTOM = '--ds-chrome-bottom';

/** A style object that publishes chrome sizes onto the element it is spread on. */
export function chromeVars(top?: number, bottom?: number): Record<string, string> {
  const vars: Record<string, string> = {};
  if (top !== undefined) vars[CHROME_TOP] = `${top}px`;
  if (bottom !== undefined) vars[CHROME_BOTTOM] = `${bottom}px`;
  return vars;
}
