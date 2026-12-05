/*
  The one z-index scale of the system (CONVENTIONS 5: z-index values come only from here).

  Two worlds, never mixed:

    in a window   (relative to the window or panel that holds them: they never escape it)
      raised      1   a card lifted over its siblings (a CardStack panel, a Spotlight card)
      band        10  the frosted header and footer bands content scrolls under
      layover     20  a layer laid over a window's content (Layover's layer, Spotlight, InnerLayer)
      host        40  a host for an app's own layers (products' tool-panel host)
      tray        50  a small tray inside a window (an app's anchored tray, the Team panel in a window)

    over the page (portalled to <body>)
      app         1000  the app window (WidgeraModal is 1001; listed so nothing system sits under it)
      layer       3000  the floor of the layer stack: every registered layer stands above it
      step        10    each registered layer is one step above the one under it (scrim at +0, frame at +1)
      tooltip     3200  tooltips: above every layer a person can open by hand
      drag        3250  the card under the pointer while something is dragged (DragDrop)
      toast       3300  toasts: above everything

  A registered layer's z comes from its place in the stack: `layerZ(index)`. Unregistered floats
  that still sit over the page (a legacy portal, a date picker) use `Z.floating`, which is the stack's
  floor, so anything opened from them through the stack lands on top.
*/

export const Z = {
  /* in a window */
  raised: 1,
  band: 10,
  layover: 20,
  host: 40,
  tray: 50,

  /* over the page */
  app: 1000,
  layer: 3000,
  step: 10,
  floating: 3000,
  /** Menus and lists not (yet) registered with the stack: above the first dialogs. */
  popover: 3100,
  tooltip: 3200,
  /** The card carried under the pointer (DragDrop): over every layer, under toasts. */
  drag: 3250,
  toast: 3300,
} as const;

/** The z of the layer at `index` in the stack (0 = the bottom one). Its scrim takes it, its frame `+ 1`. */
export function layerZ(index: number): number {
  return Z.layer + (index + 1) * Z.step;
}
