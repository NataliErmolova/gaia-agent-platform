# Type: one vocabulary

Every piece of text in a system screen is a `Text` (paragraph sizes) or a `Heading` (title sizes).
Both draw the Figma type scale in `tokens/tokens.css` (`ds-text-*`: size, line height, tracking), a
weight and a tone. Nothing else sets a font size, a line height or an ink colour.

```tsx
<Text size="sm" tone="secondary">Last synced 5 min ago</Text>
<Text as="p" size="xs" tone="tertiary" lines={2}>{description}</Text>
<Heading as="h3" size="h6">Fields</Heading>
```

## The scale

| Prop | Class | Size / line | Tracking |
|---|---|---|---|
| `Text size="xs"` | `ds-text-p-xs` | 12 / 16 | 0 |
| `Text size="sm"` (default) | `ds-text-p-sm` | 14 / 20 | 0 |
| `Text size="md"` | `ds-text-p-md` | 16 / 24 | 0 |
| `Text size="lg"` | `ds-text-p-lg` | 18 / 28 | 0 |
| `Heading size="h6"` (default) | `ds-text-h6` | 20 / 28 | 0 |
| `Heading size="h5"` | `ds-text-h5` | 24 / 32 | 0 |
| `Heading size="h4"` | `ds-text-h4` | 28 / 36 | 0 |
| `Heading size="h3"` | `ds-text-h3` | 32 / 40 | 0 |
| `Heading size="h2"` | `ds-text-h2` | 36 / 44 | 0 |
| `Heading size="h1"` | `ds-text-h1` | 40 / 48 | -0.01em |
| `Heading size="display-sm"` | `ds-text-display-sm` | 48 / 56 | -0.02em |
| `Heading size="display-lg"` | `ds-text-display-lg` | 56 / 52 | -0.03em |

`weight`: `regular` (Text default) · `medium` · `semibold` (Heading default) · `bold`.

`tone`: `primary` (default) · `secondary` · `tertiary` · `quaternary` (the website ink, `text-text-*`,
which an inverted `SurfaceScope` swaps) · `accent` · `success` · `warning` · `danger` · `info` (the
site's hues, `text-{primary,green,orange,red,blue}-shades-base`) · `onColor` (white on a colour) ·
`inherit`.

`truncate` cuts one line; `lines={n}` clamps to n lines. `as` picks the element (`span` / `h2` by
default). Both carry `data-ds-component` and `data-ds-text`, which keeps the legacy `h1…h6`/`p` rules in
`app/globals.css` off them.

For the one element that cannot be a `Text` (an `<input>`'s own type), `textClass({ size, weight, tone })`
returns the same classes.

## Mapping from the older vocabularies

Six vocabularies drifted apart (about 1,560 uses under `app/dev/system`). Each maps onto the props
below. "Exact" means same size, line height and weight; the tracking column says what changes.

### `ds-p-*` (globals.css, Figma paragraph styles, ~580 uses)

| Legacy | Text | Tracking |
|---|---|---|
| `ds-p-md-regular` / `-medium` / `-semibold` | `size="md" weight="regular" / "medium" / "semibold"` | legacy 0.2px, system 0 |
| `ds-p-sm-regular` / `-medium` / `-semibold` | `size="sm" weight=…` | legacy 0.1px, system 0 |
| `ds-p-xs-regular` / `-medium` / `-semibold` | `size="xs" weight=…` | legacy 0.2px, system 0 |

The 0.1–0.2px tracking is the only difference (Figma's type tokens say 0). Where a migrated screen
must keep it exactly, set the token on the element: `[--ds-text-p-sm-tracking:0.1px]` (the system's
bare field does this, see `Input/fieldLook.ts`). Moving to 0 is a design decision, not a refactor.

### `text-[Npx]` (arbitrary sizes, ~365 uses)

| Legacy | Text | Note |
|---|---|---|
| `text-[10px]`, `text-[11px]` | `size="xs"` | off-scale; 12px is the smallest system size: a visible change, decide per screen |
| `text-[12px]` | `size="xs"` | the line height becomes 16px |
| `text-[13px]` | `size="sm"` (14) or `size="xs"` (12) | off-scale (the 3D Agents tabs and rows); visible change |
| `text-[14px]` | `size="sm"` | line height becomes 20px |
| `text-[15px]` | `size="sm"` or `size="md"` | off-scale |
| `text-[16px]` | `size="md"` | |
| `text-[18px]` | `size="lg"` | |
| `text-[20px]` / `[24px]` / `[28px]` / `[32px]` | `Heading size="h6"` / `"h5"` / `"h4"` / `"h3"` | |

### `xs-typography` / `sm-typography` / `md-typography` / `lg-typography` (globals.css, ~230 uses)

These are responsive (one step smaller below the `sm-layout` breakpoint) and medium weight.

| Legacy | Text (at sm-layout and up) | Below sm-layout |
|---|---|---|
| `xs-typography` | `size="xs" weight="medium"` | legacy 11/14, system stays 12/16 |
| `sm-typography` | `size="sm" weight="medium"` | legacy 12/16, system stays 14/20 |
| `md-typography` | `size="md" weight="medium"` | legacy 14/20, system stays 16/24 |
| `lg-typography` | `size="lg" weight="medium"` | legacy 16/24, system stays 18/28 |

The system scale is not responsive. A screen that needs the phone step chooses the smaller size
itself, e.g. `size={phone ? 'xs' : 'sm'}`.

### Tailwind `text-xs` / `text-sm` / `text-base` / `text-lg` (~230 uses)

| Legacy | Text | |
|---|---|---|
| `text-xs` | `size="xs"` | exact (12/16) |
| `text-sm` | `size="sm"` | exact (14/20) |
| `text-base` | `size="md"` | exact (16/24) |
| `text-lg` | `size="lg"` | exact (18/28) |

### `ds-text-*` (the system scale itself, ~570 uses)

| Legacy | Text |
|---|---|
| `ds-text-p-xs` / `-sm` / `-md` / `-lg` | `Text size="xs" / "sm" / "md" / "lg"` (exact) |
| `ds-text-h6` … `ds-text-h1`, `ds-text-display-*` | `Heading size="h6" …` (exact) |
| `font-medium` / `font-semibold` next to it | `weight="medium"` / `"semibold"` |

### `paragraph-*` (globals.css, responsive, ~70 uses)

| Legacy | Text (at sm-layout and up) | Below sm-layout |
|---|---|---|
| `paragraph-large` | `size="lg"` (18/28) | legacy 16/24 |
| `paragraph-medium` | `size="md"` (16/24) | legacy 14/20, tracking 0.2px |
| `paragraph-small` | `size="sm"` (14/20) | legacy 12/16, tracking 0.1px |
| `paragraph-xsmall` | `size="xs"` (12/16) | legacy 11/14, tracking 0.2px |

`paragraph-*` also sets `text-text-primary`: `tone="primary"` (the default).

### Colours next to the type class

| Legacy | `tone` |
|---|---|
| `text-text-primary`, `text-[var(--ds-text-default-primary)]`, `text-[var(--sys-ink)]` | `primary` |
| `text-text-secondary`, `…default-secondary`, `--sys-ink-muted` | `secondary` |
| `text-text-tertiary`, `…default-tertiary`, `--sys-ink-subtle` | `tertiary` |
| `text-text-quaternary`, `…default-quaternary`, `--sys-ink-faint` | `quaternary` |
| `text-primary-shades-base`, `--sys-accent-text` | `accent` |
| `text-green-shades-base` | `success` |
| `text-orange-shades-base` | `warning` |
| `text-red-shades-base`, `text-[var(--ds-text-error-tertiary)]` | `danger` |
| `text-blue-shades-base` | `info` |
| `text-generic-white`, `text-[var(--ds-text-oncolor-primary)]` | `onColor` |

The Figma ink (`--ds-text-default-*`, tertiary 0.56) and the site ink (`--text-*`, tertiary 0.6) differ
by a few percent of alpha (PALETTE.md). `Text` uses the site ink.

## Rules

- No `text-[Npx]`, no `leading-*`, no `tracking-*`, no ink colours in `className`: use the props.
- `className` on a Text is for layout only (`flex-1`, `min-w-0`, `text-center`, `tabular-nums`).
- A title is a `Heading`; pick `as` for the outline level and `size` for the look.
- Text inside a system control (a field, a chip, a tab) is the control's job, not a Text inside it.
