# Working with components/system (for AI agents and developers)

Read this before building or changing UI. It records the mistakes made while rebuilding the
Products app on this system (Nov 2026), so they are not made again. The rules themselves are in
`CONVENTIONS.md`; the vocabulary in `vocabulary.ts`; every component's usage in its `*.contract.ts`.
The component library page is `/dev/system` (the old test page with the rebuilt apps is
`/dev/system/playground`).

## Workflow

1. Find the component in the library (`/dev/system`) or the contracts (`components/system/**/*.contract.ts`).
   Read its contract: purpose, use when, don't use when, placement, slots, variants, what it handles.
   Don't learn a component by reading its source.
2. Use the canonical component. If a contract says `status: 'deprecated'`, use its `replacedBy`.
3. Compose with props, slots and variants only. If the look you need doesn't exist, **stop and add a
   variant to the component** (and its contract), then use it. Never patch the page.
4. Typecheck the files you touched with a scoped tsconfig. Look at the result once in the browser.

## Never do this (each one caused real bugs)

| Don't | Why | Do instead |
|---|---|---|
| Type a clearance number (`pt-[76px]`, `pb-24`, `paddingBottom: 88`) | Header bands are 80px; shells used 72–88 and blurred the first container's border; fixed footers left empty space at the bottom of panels | Let the chrome publish `--ds-chrome-top/bottom`; scroll roots pad by them |
| Add your own bottom padding "for the island" | The panel shell already measures its footer; you get double space | Nothing: shells clear their footer when it shows |
| Give a list `maxHeight` inside a dialog or panel that scrolls | Scroll trap: the page stops scrolling under the mouse | Let it grow, or fold with "Show more" |
| Pick a background shade by hand (`bg-bg-solid-primary`, `bg-bg-opacity-*`) | Shades depend on what a box sits on; translucent tokens change with the parent; containers ended up the wrong shade | Use the container components; they read the Surface context. Use `SurfaceScope inverted` for dark panels with gray containers |
| Restyle a component's insides from outside (`[&_x]:`, `[&>*]:`, `!bg-…`, `!border-b-0`) | Breaks when the child changes; fights other overrides | Add a variant; containers pass it down through context |
| Use negative margins to cancel a parent's gap | Breaks as soon as the parent's padding changes | Containers own space; children have no outer margin |
| Let a grid stretch panels | Short panels become tall empty boxes | Panels hug content; `fill` only when asked |
| Open a panel with a home-made box, a `fixed` div, or a portal into some host | Wrong z-index, no dim, Escape closes the wrong layer, confirms render under the scrim, no exit animation | Use `Panel` (dialog/sheet/popover), `Layover` (inside a window), `Confirm`. They register with the layer stack |
| Unmount an open dialog from the parent | The closing animation never plays | Keep it mounted and set `open={false}` |
| Add a document `keydown` listener for Escape | Capture listeners fire in registration order; the outer panel closed, fields never got Escape | Let the layer stack route Escape; claim it with `onEscape` if needed |
| Use raw `<button>`, `<input>`, `<select>`, `AiInput`, `FIELD_CLASS` | Recreates looks that drift; no Assistant hints; no states | `Button`, `Input`, `Select`, `Textarea`, `Toggle`, `Chip`, `Tabs` |
| Import from `app/dev/system/rebuild/compat` or `app/dev/system/candidates` in new code | Three tiers for one job; you get the old API | Import from `@/components/system` |
| Invent a prop name (`intent` on a badge, `color` for meaning, `after`, `headerActions`, `onChange` on a toggle) | Every component spoke a different language | `tone`, `size`, `variant`, `actions`, `trailing`, `onValueChange`, `onCheckedChange` (see vocabulary.ts) |
| Write long explanations in the UI | The owner wants pages that are straight to the point | One line, the rest behind a `Help` (?) |
| Use `text-[Npx]` or a type class from another vocabulary | Six type vocabularies drifted apart | The system text styles (`ds-text-*`) or the Text component |
| Put `ds-ring` on an element that is not positioned | The ring is an absolute `::before`: it drew around the nearest positioned ancestor (a whole app window got a second frame, 2026-12-02) | Give the ringed element `relative` (or absolute/fixed) |
| Leave global CSS that targets elements or `.ds-*` classes | `.ds-field-row` drew lines under every row; `input[type=checkbox]` shifted checkboxes; headings inherited 32px | System CSS lives in `components/system/tokens`; globals are scoped out of system roots |

## Owner preferences (UI)

- Panels: dark panel, gray containers on top (layering like the App Store); one container per block;
  content centred; titles in a badge (TitleIsland) with an icon; header actions on the right.
- Rows: name on the left, small round actions on the right; counts as small badges.
- Panels open centred over a dimmed window, or as an overlay (Layover) inside the panel they came
  from; never dropped from a row or unfolded over their button.
- Everything animates (enter, exit, height). Nothing jumps when data arrives.
- Permission-aware: hide what a member can never do; disable (with the reason) what they can't do now.
- Don't change the design of shared components when fixing one app.
- Screenshots: check the result once, don't screenshot every small change.

## Checklist before you finish

- [ ] Only components from `@/components/system`, canonical ones, documented props.
- [ ] No clearance numbers, no `!`, no `[&…]`, no hand-picked shades, no outer margins.
- [ ] Overlays through Panel / Layover / Confirm; nothing unmounted while open.
- [ ] New or changed component: contract and example updated in the same change.
- [ ] Scoped typecheck passes.
