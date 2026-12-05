'use client';

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { SearchField } from '../Input/SearchField';
import { EMOJI_BY_CHAR, EMOJI_CATEGORIES, type Emoji } from './emojiData';

/*
  EmojiPicker: choosing an emoji. Search by name, jump between categories, recently used first; the
  arrow keys move through the grid, Enter picks (from the search, the first match). It is the body of a
  popover (MessageComposer's emoji button); it draws no container of its own.
*/

const COLUMNS = 8;
const RECENT_KEY = 'design:emoji-recent';
const RECENT_MAX = 16;

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string' && EMOJI_BY_CHAR.has(c)) : [];
  } catch {
    return [];
  }
}

function rememberRecent(char: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([char, ...readRecent().filter(c => c !== char)].slice(0, RECENT_MAX)));
  } catch {
    // Private windows and blocked storage: recents are a convenience only.
  }
}

export interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  /** A line under the grid (what an emoji costs on SMS). */
  footer?: ReactNode;
  className?: string;
}

const CELL =
  'flex aspect-square items-center justify-center rounded-[10px] text-[22px] leading-none outline-none transition-[background-color,transform] duration-100 hover:bg-[var(--ds-bg-states-gray-accent-default)] focus-visible:bg-[var(--ds-bg-states-gray-accent-default)] focus-visible:[box-shadow:var(--ds-shadow-focus-gray)] active:scale-95';

export function EmojiPicker({ onSelect, footer, className }: EmojiPickerProps) {
  const [query, setQuery] = useState('');
  const [recent] = useState(readRecent);
  const [active, setActive] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) return [{ id: 'results', label: 'Results', emoji: EMOJI_CATEGORIES.flatMap(c => c.emoji).filter(e => e.words.some(w => w.startsWith(q))) }];
    const recentEmoji = recent.map(c => EMOJI_BY_CHAR.get(c)).filter((e): e is Emoji => !!e);
    return [...(recentEmoji.length ? [{ id: 'recent', label: 'Recently used', emoji: recentEmoji }] : []), ...EMOJI_CATEGORIES];
  }, [query, recent]);

  const pick = (e: Emoji) => {
    rememberRecent(e.char);
    onSelect(e.char);
  };
  const cells = () => Array.from(scroller.current?.querySelectorAll<HTMLButtonElement>('[data-emoji]') ?? []);
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = cells();
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS };
    const next = e.key in step ? i + step[e.key] : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : null;
    if (next == null) return;
    e.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, next))]?.focus();
  };
  const onScroll = () => {
    const box = scroller.current;
    if (!box || query) return;
    const heads = Array.from(box.querySelectorAll<HTMLElement>('[data-section]'));
    const current = heads.filter(h => h.offsetTop <= box.scrollTop + 8).pop() ?? heads[0];
    setActive(current?.dataset.section ?? null);
  };
  const jumpTo = (id: string) => {
    const box = scroller.current;
    const head = box?.querySelector<HTMLElement>(`[data-section="${id}"]`);
    if (box && head) box.scrollTo({ top: head.offsetTop, behavior: 'smooth' });
    setActive(id);
  };
  const tabs = [
    ...(recent.length ? [{ id: 'recent', label: 'Recently used', glyph: '🕘' }] : []),
    ...EMOJI_CATEGORIES.map(c => ({ id: c.id, label: c.label, glyph: c.emoji[0].char })),
  ];
  const shown = active ?? tabs[0]?.id;

  return (
    <div data-ds-component="EmojiPicker" className={cn('flex h-[340px] min-h-0 flex-col gap-2 p-2', className)}>
      <SearchField size="sm" value={query} onValueChange={setQuery} placeholder="Search emoji" aria-label="Search emoji" autoFocus
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); cells()[0]?.focus(); }
          if (e.key === 'Enter') { e.preventDefault(); const first = sections[0]?.emoji[0]; if (first) pick(first); }
        }}
        ai={false} />
      {!query && (
        <div role="tablist" aria-label="Emoji categories" className="flex shrink-0 justify-between">
          {tabs.map(t => (
            <button key={t.id} type="button" role="tab" aria-selected={shown === t.id} aria-label={t.label} title={t.label} onClick={() => jumpTo(t.id)}
              data-ai-skip="emoji categories scroll the picker"
              className={cn('flex size-8 items-center justify-center rounded-full text-[16px] leading-none outline-none transition-[background-color,opacity] duration-150 focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]',
                shown === t.id ? 'bg-[var(--ds-bg-states-gray-accent-default)]' : 'opacity-60 hover:opacity-100')}>
              {t.glyph}
            </button>
          ))}
        </div>
      )}
      <div ref={scroller} onScroll={onScroll} onKeyDown={onGridKey} className="relative min-h-0 flex-1 overflow-y-auto">
        {sections.every(s => s.emoji.length === 0) ? (
          <p className="ds-text-p-sm py-8 text-center text-[var(--ds-text-default-tertiary)]">No emoji found</p>
        ) : (
          sections.map(s => (
            <section key={s.id} data-section={s.id} aria-label={s.label}>
              <h4 className="ds-text-p-xs sticky top-0 z-[1] bg-[var(--sys-surface)] px-1 pb-1 pt-2 font-medium text-[var(--ds-text-default-tertiary)]">{s.label}</h4>
              <div className="grid" style={{ gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))` }}>
                {s.emoji.map(e => (
                  <button key={`${s.id}-${e.char}`} type="button" data-emoji="" aria-label={e.words[0]} title={e.words[0]} onClick={() => pick(e)}
                    data-ai-skip="the emoji grid is carried by the composer's emoji button" className={CELL}>
                    {e.char}
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
      {footer && <p className="ds-text-p-xs shrink-0 px-1 text-[var(--ds-text-default-tertiary)]">{footer}</p>}
    </div>
  );
}
