# One palette

The system draws every colour from one palette: the `--ds-*` tokens in `tokens.css`.

- **Base:** the DS_Nairos Figma export (`figma-tokens.json`).
- **Added:** the website colours Figma has no token for (`website-colors.json`), copied in as `--ds-*`
  with the website's exact light and dark values. The biggest one is the brand indigo: the site's
  `rgba(75,78,252)` (`--primary-shades-base`), where Figma only has `#5856d6`.
- Both are written by `generate-tokens.mjs`. Edit the JSON, then run
  `node components/system/tokens/generate-tokens.mjs`. Never edit `tokens.css` by hand.
- The website tokens in `app/globals.css` (`--bg-*`, `--text-*`, `--stroke-*`, `--primary-*`, ...) and
  their Tailwind utilities (`bg-bg-solid-base`, `text-text-primary`, ...) stay: the rest of the site
  uses them. They are **aliases** of the tokens below (same values), not a second palette.
- `semantic.css` names roles on top (`--sys-*`). The Figma indigo tokens are pointed at the website
  indigo there, so `--ds-*-indigo-*` and `--ds-color-primary-*` are the same colour.

Surfaces (ground, panel, container, row) are not picked by colour: containers read the Surface context
(`foundations/surface.tsx`, `SURFACE_FILL` / `SURFACE_CLASS`). Today those classes use the website
utilities on purpose, so the inverted swap (`<SurfaceScope inverted>`) keeps applying to them.

## Roles

| Role | Use | Aliases (same value) |
|---|---|---|
| **Ground** (page, window body, darker layer) | `--ds-bg-surface-ground` | `--bg-solid-base`, `bg-bg-solid-base`, `--sys-bg`* |
| **Panel** (card, level 1) | `--ds-bg-surface-raised` | `--bg-solid-primary`, `bg-bg-solid-primary`, `--layer-surface-fill` |
| **Container** (block of rows in a panel, level 2) | `--ds-bg-overlay-base-tertiary` | `--bg-opacity-base-tertiary`, `bg-bg-opacity-base-tertiary`, `--layer-column-fill` |
| **Well** (recessed group, PanelCard `base`) | `--ds-bg-overlay-gray-secondary` | `--bg-opacity-gray-secondary`, `bg-bg-opacity-gray-secondary` |
| **Row** (level 3) | `--ds-bg-surface-raised` | `--bg-solid-primary` |
| **Glass** (window frame, islands) | `--ds-bg-overlay-base-quaternary` | `--bg-opacity-base-quaternary` |
| **Secondary solid** | `--ds-bg-surface-secondary` | `--bg-solid-secondary` |
| **Neutral fill** (chip, hover wash, site gray) | `--ds-bg-fill-gray-quaternary` … `-primary` | `--gray-fill-*`, `bg-gray-fill-*` |
| **Neutral state** (system hover / pressed) | `--ds-bg-states-gray-accent-default` / `-hover` / `-focus` | — (Figma) |
| **Text primary** | `--ds-text-ink-primary` | `--text-primary`, `text-text-primary` (Figma `--ds-text-default-primary` is the same in light, `#fff` in dark) |
| **Text strong** (opaque theme-relative ink) | `--ds-text-ink-strong` | `--black` (black in light, white in dark) |
| **Text secondary** | `--ds-text-ink-secondary` | `--text-secondary`, `text-text-secondary` |
| **Text tertiary** | `--ds-text-ink-tertiary` | `--text-tertiary`, `text-text-tertiary` (Figma tertiary is 0.56, the site 0.6) |
| **Text quaternary** | `--ds-text-ink-quaternary` | `--text-quaternary`, `text-text-quaternary` |
| **Text on a colour** | `--ds-text-oncolor-primary` | `--generic-white`, `text-generic-white` |
| **Text on the inverse surface** | `--ds-text-ink-ondark-*` | `--text-*-onDark` |
| **Stroke** primary / secondary / tertiary | `--ds-stroke-default-accent-primary` / `-secondary` / `-tertiary` | `--stroke-primary` / `-secondary` / `-tertiary`, `border-stroke-*` (identical light and dark) |
| **Ring** (card edge) | `.ds-ring` (`--widgera-gradient-stroke`) | `.border-gradient-v2` |
| **Accent** solid | `--ds-color-primary-base` | `--primary-shades-base`, `bg-primary-shades-base`, `--sys-indigo`, `--sys-accent`, `--ds-bg-states-indigo-solid-default` |
| Accent hover / pressed | `--ds-color-primary-plus12` / `--ds-color-primary-minus12` | `--primary-shades-12` / `--primary-shades--12` |
| Accent soft / deep | `--ds-color-primary-plus24` / `--ds-color-primary-minus24` | `--primary-shades-24` / `--primary-shades--24` |
| **Accent fill** | `--ds-color-primary-fill-quaternary` (… `-tertiary`, `-secondary`, `-primary`) | `--primary-fill-*`, `bg-primary-fill-*`, `--sys-accent-soft` |
| **Accent text** | `--ds-color-primary-base` | `text-primary-shades-base`, `--ds-text-indigo-tertiary`, `--sys-accent-text` |
| **Success** solid / fill / text | `--ds-color-green-base` / `--ds-color-green-fill-quaternary` / `--ds-color-green-base` | `--green-shades-base`, `--green-fill-*` |
| **Warning** solid / fill / text | `--ds-color-orange-base` / `--ds-color-orange-fill-quaternary` / `--ds-color-orange-base` | `--orange-shades-base`, `--orange-fill-*` |
| **Danger** solid / fill / text | `--ds-color-red-base` / `--ds-color-red-fill-quaternary` / `--ds-color-red-base` | `--red-shades-base`, `--red-fill-*` |
| **Info** solid / fill / text | `--ds-color-blue-base` / `--ds-color-blue-fill-quaternary` / `--ds-color-blue-base` | `--blue-shades-base`, `--blue-fill-*` |
| Purple, pink, yellow, Apple indigo, gray shades | `--ds-color-{purple,pink,yellow,indigo}-*`, `--ds-color-gray-{1..5,6,minus1..minus5}` | `--{hue}-shades-*`, `--{hue}-fill-*`, `--gray-shades-*` |

\* `--sys-bg` points at Figma's `--ds-bg-surface-base-1` (`#f1f2f7`), one step off the site's
`#f2f2f7`. Use `--ds-bg-surface-ground`.

### Tones: Figma vs. site

The Figma tone tokens (`--ds-bg-states-success-*`, `--ds-text-success-*`, `-warning-`, `-error-`) are a
different set of hues from the site's (`#2dc355` vs. the site's `#30d158` green in light mode, and so
on). Parts that already use the Figma tone tokens (badges, PanelCard's tone discs, ListRow) keep them;
the site's hues above are what the rest of the website shows. Moving a part from one to the other
changes its colour, so it is a design decision, not a refactor.

## Naming of the added tokens

```
--ds-bg-surface-{ground,raised,secondary}        solid surfaces
--ds-bg-overlay-{base,white,gray}-{q,t,s,p}      translucent surfaces (site bg-opacity-*)
--ds-bg-fill-gray-{q,t,s,p}                      site gray fills
--ds-text-ink-{primary..quaternary}              site ink
--ds-text-ink-ondark-{primary..quaternary}       site ink on the inverse surface
--ds-color-{hue}-{plus24,plus12,base,minus12,minus24}   site colour ramps (+24 / -24 are the site's steps)
--ds-color-{hue}-fill-{quaternary..primary}      site colour fills
--ds-color-gray-{1..5,6,minus1..minus5}          site gray shades
```

The full list, with the website token each one copies, is the comment table at the top of `tokens.css`.
