'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { TitleIsland } from '../Layer/Layer';

/**
 * How the cards inside a region head themselves (owner, 2026-11-25, the product window first):
 *   - `title: 'badge'` puts each card's name in a gray badge whose edge lines up with the content
 *     under it (a plain title sits 16px further out than the text in a card's wells);
 *   - `fold: false` takes the fold chevron away and keeps every card open.
 * Opt-in per region with <CardHeads>; outside one, cards keep their plain title and their fold.
 * Read by PanelCard (and so SectionCard and FoldingCard, its deprecated presets) through
 * `useCardHeads()`, and by CardTitle. Nothing is drawn by CardHeads itself: it is context only.
 */
export interface CardHeadStyle {
  title: 'text' | 'badge';
  fold: boolean;
}

const DEFAULT: CardHeadStyle = { title: 'text', fold: true };
const CardHeadContext = createContext<CardHeadStyle>(DEFAULT);

export function CardHeads({ title = 'text', fold = true, children }: Partial<CardHeadStyle> & { children: ReactNode }) {
  return <CardHeadContext.Provider value={{ title, fold }}>{children}</CardHeadContext.Provider>;
}

export const useCardHeads = () => useContext(CardHeadContext);

/**
 * @deprecated PanelCard now places its own head (16px from the top, 24px in with a badge title) and
 * no longer uses this. Kept for callers outside the system.
 *
 * With badge titles, the head is its own band (owner, 2026-11-25): the badge 8px under the card's
 * top edge and 24px in from its left, no line under
 * the band, then the content. `padding` is the card's own inset, which the band reaches past.
 */
export function headBand(padding = 16): { className: string; style: { marginInline: number; marginTop: number; marginBottom: number; paddingInline: number } } {
  // 16px above the title island and 16px below it (the card's own gap), so the head sits in
  // the middle of its band (owner, 2026-11-25).
  return {
    className: '',
    style: { marginInline: -padding, marginTop: -(padding - 16), marginBottom: 0, paddingInline: 24 },
  };
}

/** A card's name as the region heads it: the plain title, or the same words in a badge. */
export function CardTitle({ children, className, icon, count }: { children: ReactNode; className?: string; icon?: ReactNode; count?: number }) {
  const { title } = useCardHeads();
  // The name in the system's title island (owner, 2026-11-25), the panel's icon in its disc.
  if (title === 'badge')
    return (
      <h3 data-ds-text="" className={['flex min-w-0', className].filter(Boolean).join(' ')}>
        <TitleIsland
          icon={icon}
          iconBg="bg-[var(--ds-bg-states-gray-accent-default)]"
          iconFg="text-text-secondary"
          title={children}
          count={count}
          fluid
          className="ds-text-p-sm max-w-full"
        />
      </h3>
    );
  return <h3 data-ds-text="" className={['ds-text-p-md min-w-0 truncate font-semibold text-[var(--ds-text-default-primary)]', className].filter(Boolean).join(' ')}>{children}</h3>;
}
