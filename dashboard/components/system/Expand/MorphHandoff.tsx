'use client';

import { createContext, useCallback, useContext, useRef, type ReactNode, type RefObject } from 'react';
import type { PicturePoint, ViewportBox } from '@/components/layers/boxMorph';

export interface MorphSnapshot {
  /** The origin as drawn at the time of navigation, even during an interrupted motion. */
  box: ViewportBox;
  /** Optional registered media position, for a picture that must keep its proportions. */
  picture: PicturePoint | null;
  /** Geometry for additional named surfaces that travel independently of the main box. */
  parts?: Readonly<Record<string, ViewportBox>>;
}

type HandoffKey = string | number;
const Handoff = createContext<RefObject<{ key: HandoffKey; snapshot: MorphSnapshot } | null> | null>(null);

/** A scoped, one-shot transfer of geometry between views that don't share a mounted origin. */
export function MorphHandoff({ children }: { children: ReactNode }) {
  const pending = useRef<{ key: HandoffKey; snapshot: MorphSnapshot } | null>(null);
  return <Handoff.Provider value={pending}>{children}</Handoff.Provider>;
}

export function useRecordMorph() {
  const pending = useContext(Handoff);
  return useCallback((key: HandoffKey, box: ViewportBox | null, picture: PicturePoint | null = null, parts?: MorphSnapshot['parts']) => {
    if (pending) pending.current = box && box.width > 0 && box.height > 0 ? { key, snapshot: { box, picture, parts } } : null;
  }, [pending]);
}

export function useTakeMorph() {
  const pending = useContext(Handoff);
  return useCallback((key: HandoffKey): MorphSnapshot | null => {
    const captured = pending?.current;
    if (pending) pending.current = null;
    return captured?.key === key ? captured.snapshot : null;
  }, [pending]);
}
