/*
  The one prop vocabulary every system component speaks (owner, 2026-11-26: "make them so much more
  coherent", design unchanged). A concept has exactly one prop name and one value set. Old names stay
  accepted as deprecated aliases so no app breaks; `deprecated()` warns once in development.

    concept              prop               values
    meaning colour       tone               neutral | accent | success | warning | danger | info
    control height       size               sm | md | lg            (xl only where Figma has it)
    container width      width              sm | md | lg | xl | fill
    visual treatment     variant            per component, closed union, documented in its contract
    header buttons       actions            ReactNode (buttons on the right of a title)
    value at a row end   trailing           ReactNode (a count, a badge, a switch)
    line under a title   description        ReactNode
    leading glyph        icon               ReactNode
    busy                 loading            boolean
    value change         onValueChange      (value) => void
    boolean change       onCheckedChange    (checked) => void
    menu pick            onSelect           (value) => void
    text edit commit     onCommit           (text) => void
    close                onClose            () => void
    visible name         label              ReactNode (always shown)
    hidden name          aria-label         string
    Assistant                 ai                 AiHint | false
*/

/** What a colour means. Never a raw colour name. */
export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

/** Height of a control (buttons, fields, chips, badges, toggles). */
export type Size = 'sm' | 'md' | 'lg';

/** Width of a container (panels, dialogs, sheets). */
export type Width = 'sm' | 'md' | 'lg' | 'xl' | 'fill';

/** Old tone spellings and the tone they mean (for aliases). */
export const TONE_ALIASES: Record<string, Tone> = {
  default: 'neutral',
  gray: 'neutral',
  grey: 'neutral',
  quiet: 'neutral',
  primary: 'accent',
  indigo: 'accent',
  secondary: 'info',
  blue: 'info',
  green: 'success',
  ok: 'success',
  orange: 'warning',
  warn: 'warning',
  caution: 'warning',
  red: 'danger',
  error: 'danger',
  critical: 'danger',
};

/** Reads any tone spelling (new or old) as a Tone. Unknown values fall back to neutral. */
export function toTone(value: string | null | undefined, fallback: Tone = 'neutral'): Tone {
  if (!value) return fallback;
  if (value === 'neutral' || value === 'accent' || value === 'success' || value === 'warning' || value === 'danger' || value === 'info') return value;
  return TONE_ALIASES[value] ?? fallback;
}

const warned = new Set<string>();
/**
 * Marks an old prop as deprecated: warns once per component+prop in development, never in production.
 * Use it where a component still accepts the old name: `if (after !== undefined) deprecated('FieldRow', 'after', 'actions')`.
 */
export function deprecated(component: string, oldProp: string, newProp: string) {
  if (process.env.NODE_ENV === 'production') return;
  const key = `${component}.${oldProp}`;
  if (warned.has(key)) return;
  warned.add(key);
  // eslint-disable-next-line no-console
  console.warn(`[system] <${component}> \`${oldProp}\` is deprecated: use \`${newProp}\`. See components/system/CONVENTIONS.md.`);
}
