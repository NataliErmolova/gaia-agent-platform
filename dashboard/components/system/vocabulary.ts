export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';
export type Size = 'sm' | 'md' | 'lg';
export type Width = 'sm' | 'md' | 'lg' | 'xl' | 'fill';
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
export function toTone(value: string | null | undefined, fallback: Tone = 'neutral'): Tone {
    if (!value)
        return fallback;
    if (value === 'neutral' || value === 'accent' || value === 'success' || value === 'warning' || value === 'danger' || value === 'info')
        return value;
    return TONE_ALIASES[value] ?? fallback;
}
const warned = new Set<string>();
export function deprecated(component: string, oldProp: string, newProp: string) {
    if (process.env.NODE_ENV === 'production')
        return;
    const key = `${component}.${oldProp}`;
    if (warned.has(key))
        return;
    warned.add(key);
    console.warn(`[system] <${component}> \`${oldProp}\` is deprecated: use \`${newProp}\`. See components/system/CONVENTIONS.md.`);
}
