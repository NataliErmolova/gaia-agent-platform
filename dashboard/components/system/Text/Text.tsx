import '../tokens/tokens.css';
import type { CSSProperties, ElementType, HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
export type TextSize = 'xs' | 'sm' | 'md' | 'lg';
export type HeadingSize = 'h6' | 'h5' | 'h4' | 'h3' | 'h2' | 'h1' | 'display-sm' | 'display-lg';
export type TextWeight = 'regular' | 'medium' | 'semibold' | 'bold';
export type TextTone = 'primary' | 'secondary' | 'tertiary' | 'quaternary' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'onColor' | 'inherit';
const TEXT_SIZE: Record<TextSize, string> = { xs: 'ds-text-p-xs', sm: 'ds-text-p-sm', md: 'ds-text-p-md', lg: 'ds-text-p-lg' };
const HEADING_SIZE: Record<HeadingSize, string> = {
    h6: 'ds-text-h6',
    h5: 'ds-text-h5',
    h4: 'ds-text-h4',
    h3: 'ds-text-h3',
    h2: 'ds-text-h2',
    h1: 'ds-text-h1',
    'display-sm': 'ds-text-display-sm',
    'display-lg': 'ds-text-display-lg',
};
const WEIGHT: Record<TextWeight, string> = { regular: 'font-normal', medium: 'font-medium', semibold: 'font-semibold', bold: 'font-bold' };
const TONE: Record<TextTone, string | undefined> = {
    primary: 'text-text-primary',
    secondary: 'text-text-secondary',
    tertiary: 'text-text-tertiary',
    quaternary: 'text-text-quaternary',
    accent: 'text-primary-shades-base',
    success: 'text-green-shades-base',
    warning: 'text-orange-shades-base',
    danger: 'text-red-shades-base',
    info: 'text-blue-shades-base',
    onColor: 'text-generic-white',
    inherit: undefined,
};
export function textClass({ size = 'sm', weight, tone, truncate, lines, }: {
    size?: TextSize | HeadingSize;
    weight?: TextWeight;
    tone?: TextTone;
    truncate?: boolean;
    lines?: number;
}) {
    const sizeClass = size in TEXT_SIZE ? TEXT_SIZE[size as TextSize] : HEADING_SIZE[size as HeadingSize];
    return cn(sizeClass, weight && WEIGHT[weight], tone && TONE[tone], truncate && 'min-w-0 truncate', lines !== undefined && lines > 0 && 'min-w-0 overflow-hidden');
}
function clampStyle(lines: number | undefined, style: CSSProperties | undefined): CSSProperties | undefined {
    if (lines === undefined || lines <= 0)
        return style;
    return { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, ...style };
}
interface TextBaseProps extends Omit<HTMLAttributes<HTMLElement>, 'color'> {
    weight?: TextWeight;
    tone?: TextTone;
    truncate?: boolean;
    lines?: number;
    htmlFor?: string;
    children?: ReactNode;
    className?: string;
    ref?: Ref<HTMLElement>;
}
export interface TextProps extends TextBaseProps {
    size?: TextSize;
    as?: ElementType;
}
export function Text({ size = 'sm', weight = 'regular', tone = 'primary', as, truncate, lines, className, style, ref, children, ...rest }: TextProps) {
    const Tag = (as ?? 'span') as ElementType;
    return (<Tag ref={ref} data-ds-component="Text" data-ds-text={size} className={cn(textClass({ size, weight, tone, truncate, lines }), className)} style={clampStyle(lines, style)} {...rest}>
      {children}
    </Tag>);
}
export interface HeadingProps extends TextBaseProps {
    size?: HeadingSize;
    as?: ElementType;
}
export function Heading({ size = 'h6', weight = 'semibold', tone = 'primary', as, truncate, lines, className, style, ref, children, ...rest }: HeadingProps) {
    const Tag = (as ?? 'h2') as ElementType;
    return (<Tag ref={ref} data-ds-component="Heading" data-ds-text={size} className={cn(textClass({ size, weight, tone, truncate, lines }), className)} style={clampStyle(lines, style)} {...rest}>
      {children}
    </Tag>);
}
