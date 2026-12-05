import '../tokens/tokens.css';
import type { CSSProperties, ElementType, HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';

/*
  Text and Heading: the one type vocabulary of the system. They draw only the Figma type scale in
  tokens/tokens.css (`ds-text-*`: size, line height, tracking) plus a weight and a text tone, so a
  screen never picks a font size, a line height or an ink colour by hand.

    Text      paragraph sizes   xs 12/16 · sm 14/20 · md 16/24 · lg 18/28
    Heading   heading sizes     h6 20/28 · h5 24/32 · h4 28/36 · h3 32/40 · h2 36/44 · h1 40/48
                                display-sm 48/56 · display-lg 56/52

  How every older vocabulary (`ds-p-*`, `text-[Npx]`, `xs/sm/md-typography`, `text-sm/xs`,
  `paragraph-*`) maps onto these props is in TYPE.md next to this file.
*/

/** Paragraph sizes (Figma: P xs / sm / md / lg). */
export type TextSize = 'xs' | 'sm' | 'md' | 'lg';
/** Heading sizes (Figma: H6 … H1, Display sm / lg). */
export type HeadingSize = 'h6' | 'h5' | 'h4' | 'h3' | 'h2' | 'h1' | 'display-sm' | 'display-lg';
export type TextWeight = 'regular' | 'medium' | 'semibold' | 'bold';
/**
 * The colour of text. Ink steps (`primary` … `quaternary`), a meaning (`accent`, `success`,
 * `warning`, `danger`, `info`), white on a colour (`onColor`), or `inherit` from the parent.
 */
export type TextTone =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'quaternary'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'onColor'
  | 'inherit';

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
/*
  The website ink and colour utilities (aliases of --ds-text-ink-* / --ds-color-*-base, PALETTE.md):
  they are the ones an inverted SurfaceScope swaps, and the ones the screens show today.
*/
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

/** Classes of a text style, for the rare element that cannot be a Text (an <input>'s own type). */
export function textClass({
  size = 'sm',
  weight,
  tone,
  truncate,
  lines,
}: {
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
  if (lines === undefined || lines <= 0) return style;
  return { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, ...style };
}

interface TextBaseProps extends Omit<HTMLAttributes<HTMLElement>, 'color'> {
  weight?: TextWeight;
  tone?: TextTone;
  /** One line, cut with an ellipsis. */
  truncate?: boolean;
  /** At most this many lines, the last one cut with an ellipsis. */
  lines?: number;
  /** For a label pointing at a control (`as="label"`). */
  htmlFor?: string;
  children?: ReactNode;
  /** Layout-only classes (`flex-1`, `min-w-0`, `text-center`); never colour, size or spacing. */
  className?: string;
  ref?: Ref<HTMLElement>;
}

export interface TextProps extends TextBaseProps {
  /** Paragraph size. Default `sm` (14/20). */
  size?: TextSize;
  /** The element. Default `span`; `p` for a paragraph, `label`, `div`, `strong`, `em`, `small`... */
  as?: ElementType;
}

/** A run of text in the system type scale: size, weight, tone, truncation. */
export function Text({ size = 'sm', weight = 'regular', tone = 'primary', as, truncate, lines, className, style, ref, children, ...rest }: TextProps) {
  const Tag = (as ?? 'span') as ElementType;
  return (
    <Tag
      ref={ref}
      data-ds-component="Text"
      data-ds-text={size}
      className={cn(textClass({ size, weight, tone, truncate, lines }), className)}
      style={clampStyle(lines, style)}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export interface HeadingProps extends TextBaseProps {
  /** Heading size. Default `h6` (20/28), the size of panel and dialog titles. */
  size?: HeadingSize;
  /** The element. Default `h2`; set the real outline level (`h1` … `h6`), independent of `size`. */
  as?: ElementType;
}

/** A title in the system type scale. The element (outline level) and the size are independent. */
export function Heading({ size = 'h6', weight = 'semibold', tone = 'primary', as, truncate, lines, className, style, ref, children, ...rest }: HeadingProps) {
  const Tag = (as ?? 'h2') as ElementType;
  return (
    <Tag
      ref={ref}
      data-ds-component="Heading"
      data-ds-text={size}
      className={cn(textClass({ size, weight, tone, truncate, lines }), className)}
      style={clampStyle(lines, style)}
      {...rest}
    >
      {children}
    </Tag>
  );
}
