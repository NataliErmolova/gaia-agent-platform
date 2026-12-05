# components/system conventions

The rules every system component follows. They exist because the first app rebuilt on the system
(Products) hit the same bugs again and again: blurred borders, extra space at the bottom of panels,
wrong container shades, nested panels closing each other, scroll traps, stretched panels, and
components picked from three overlapping tiers. Each rule below removes one class of those bugs.

**The design does not change.** This is about coherence: same looks, one way to do each job.

## 1. One component per job

- Every family has one canonical component. Variants live inside it, never in a sibling with a new name.
- A duplicate becomes a thin deprecated wrapper over the canonical one (status `deprecated`,
  `replacedBy` in its contract) so apps keep compiling. It is never extended again.

## 2. One prop vocabulary

See `vocabulary.ts`. A concept has exactly one prop name and one value set:
`tone`, `size`, `width`, `variant`, `actions`, `trailing`, `description`, `icon`, `loading`,
`onValueChange`, `onCheckedChange`, `onSelect`, `onCommit`, `onClose`, `label`, `ai`.

- Old names stay accepted as aliases. Map them inside the component and call
  `deprecated('Name', 'old', 'new')` (dev-only warning). List them in the contract's `aliases`.
- `label` is always visible text. A hidden name is `aria-label`.

## 2b. Fields

- Two field styles, both first-class (owner, 2026-12-01); pick per screen and keep one style per group:
  1. **The field itself:** `Input` / `Textarea` / `Select` with `layout="labelInside"` (the label sits
     inside and moves to the top on focus or fill), no title above it. For forms people fill in.
  2. **A value row with an edit button:** `FieldRow` with an `editor` (the pen opens the system field in
     place). For settings people read more than they change (an agent's profile, its messages).
  Either way: a field that saves on its own uses `onCommit` (saves when left; Escape puts the saved
  text back); in a panel with Save / Discard every edit goes into the draft and the centred Save /
  Discard island confirms it.

- An app's settings column (a head card that names the thing, then section rows that each open a
  panel) is `SettingsPanel`: the head card and the rows share one container; a section opens over
  that container. Save / Discard shows only in the section whose own fields changed, and
  that section can't be closed (×, Escape, Back, the app crumb) until it is saved or discarded.
- Never a browser-native control (`<select>`, `<input type="color|date|range|file">`, native pickers or
  dialogs): `Select`, `ColorPicker` / `ColorSwatches`, `DatePicker`, `Slider`, `Confirm`.
- Anything that expands or opens (an editor under a row, a picker) animates through `Collapse` /
  `AutoHeight` / `Presence`, never a bare `{open && …}`.

## 3. Layout and spacing

- **No component has outer margin.** No `m-*`, no negative margins to cancel a parent's gap.
- **Containers own space.** Gap and padding come from the container (`Stack`, `Inline`, `Grid`, `Box`,
  `PanelCard`, `FieldList`...) using the spacing scale: `0 1 2 3 4 5 6` = `0 4 8 12 16 24 32` px.
- **Panels hug their content.** Stretching is an explicit `fill`, never inherited from a grid.
- **One scroll owner per stack.** A component never adds its own `overflow-auto` + `max-height`
  inside something that already scrolls. If it must cap its height, it checks `useScrollOwner()`
  and, inside a scroller, grows or folds with "Show more" instead.
- **Chrome publishes its size.** Header bands, toolbars and footer islands measure themselves and set
  `--ds-chrome-top` / `--ds-chrome-bottom` on the scroll root they float over. Only that scroll root
  pads by them. Never type a clearance number (`pt-[76px]`, `pb-24`, `88`).

## 4. Surfaces

- The surface a component sits on comes from the Surface context (`useSurface()`), not from a guess.
  Containers step one level from their parent, so nested shades are always right.
- Panels are on the darker layer and their inner containers are one step lighter, unless a region
  sets `inverted`. Inversion is a context value, never a CSS class on a subtree.
- Translucent colors are allowed; glassmorphism is not. App-window and panel shells use a translucent tint of the theme (white in light mode, black in dark mode) without blur. Content groups keep their own contrast. No `border-gradient-v2` that sets layout.
- Only the outermost layer of a stack draws a ring. A nested layer drops it.

## 5. Overlays

- Everything that opens above the page goes through the layer stack (`Layers/`): it owns z-index,
  dim, Escape (top layer only), outside press, focus trap and return, scroll lock and the closing
  animation.
- A `Layover` is the bordered container it covers: a layer opens inside that container's box and the
  container steps back; whatever should stay put (a head card, a toolbar) sits outside the Layover. The
  step-back, slide-up and reverse live only in `Layover`; apps pass `layer` and never animate it themselves.
- Forms: `dialog` (centred, dimmed), `sheet` (edge), `popover` (anchored), `layover` (inside a window,
  the parent recedes), `inline` (opens in place). Pick the form; everything else is a default.
- Every panel that opens in the middle of the screen (Panel dialog, Confirm, Modal, Dialog) dims the
  screen behind it. This is built into the component; apps never add or remove the dim themselves.
- A layer stays mounted with `open={false}` until its exit animation finishes. Never unmount an open
  layer from the parent.
- z-index values come only from `Layers/z.ts`.
- An app window uses `AppWindowModal` (16px outside on desktop/tablet and beside docks; none on a phone).
  The same app in a standalone route uses `AppFullscreen`, with no modal frame or window controls.
  Both compose `AppToolbar` (4px inside each island, including the one around the app name card; the card has 12px on its trailing side) and
  `AppWindowBody` (the app-sized surface below it). Apps supply content and actions, not their own frame or gutters.
- In `AppToolbar`, the app name card is always first, then a single Back button when there is a page to go back from, then other tools. Compact headers keep the app name, not the last breadcrumb.
- In a path (App › Section › Record), every step before the last is pressable and goes back to that place: the app's name to its home, a section to that section. Give each step an `onClick`; the parent step falls back to Back.
- The right end of every app header is the window controls island: Open in new tab, Minimize (keeps the app's state), Close (doesn't). Always all three; one the host can't do is disabled with its reason.
- Every space app supplies its project ID and permission key through the shared toolbar `team` slot. Team stays in the header, before the window controls: avatar stack on large screens, round avatar cluster on phones. Both open the same access-filtered panel. Do not put a second Team control in the app’s actions or bottom bar.
- System scroll areas scroll natively without a painted scrollbar or a reserved scrollbar gutter. Never opt back in to a visible bar.

## 6. Motion

- Durations, easings and springs come only from `motion.tsx` (`SPRING`, `DURATION`, `EASE_OUT`,
  presets). No literal durations or cubic-beziers in components.
- Content that arrives later animates its height (`AutoHeight`); skeleton to content never jumps.
- Every animation has a reduced-motion version.

## 7. Styling escape hatches

- System components do not take `className` for looks. Layout-only placement (`grid-area`, `flex-1`,
  `w-full`, `min-w-0`) is allowed through `className` while apps migrate; colour, spacing, radius,
  border and shadow overrides are not. If a look is missing, add a variant to the component.
- Never style across a component boundary (`[&_...]`, `[&>*]`). Pass a variant down through context.

## 8. Global CSS

- `app/globals.css` never styles system components. Legacy element and `.ds-*` rules are scoped out
  of system roots (`:where(:not([data-ds-component] *))`). System CSS lives in `tokens/`.
- Every system component root carries `data-ds-component="<Name>"`.

## 9. Files for each component

```
components/system/<Family>/
  <Name>.tsx            the component
  <Name>.contract.ts    defineContract({...}) — see contract.ts
  <Name>.example.tsx    compiling examples (rendered on the component library page)
```

The contract says when to use it, when not (and what instead), where it may be placed, its slots,
variants, what it handles for you, the context it reads, its aliases and anti-patterns. The dev library
uses those sections only when populated. Stable components with a live example or substantive usage
notes appear in the main catalog; short, internal and deprecated entries remain in Reference.

## 10. Assistant

Every interactive part keeps its `ai` hint (`AiHint | false`). Effects: `view`, `update`, `commit`,
`remove`. Destructive actions say so.

## 11. Working on the system

- Typecheck only the files you touched with a temporary tsconfig and
  `NODE_OPTIONS=--max-old-space-size=3072`. Never run `npm run build`. Never start a dev server.
- Don't break callers: search `app/` for every component whose props you change and keep them working.
- `index.ts` is the public surface. Add exports there for anything new.
