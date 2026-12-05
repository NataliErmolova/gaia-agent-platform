/**
 * Layers that float above every surface in the product — the notification stack, the bell panel, the
 * call window. They are portaled OUTSIDE whatever they cover, so a plain "the click landed outside my
 * box" test reads a click on one of them as a dismissal and closes the surface behind it: dismissing a
 * toast used to close the open app with it.
 *
 * Marking the layer once lets every outside-click closer skip it with a single check, instead of each
 * one growing its own list of per-component selectors.
 */
export const GLOBAL_OVERLAY = { 'data-global-overlay': 'true' } as const;

/**
 * Also the assistant's consent prompt: the AI page runtime portals the website's ConfirmModal inside a
 * `[data-ai-native-hitl]` host (lib/ai/protocol.ts AI_HITL_ATTRIBUTE, the same mark the shared page
 * protocol uses for its consent host), so answering it never dismisses the app modal behind it.
 */
const GLOBAL_OVERLAY_SELECTOR = '[data-global-overlay="true"], [data-ai-native-hitl]';

export function isGlobalOverlayTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(GLOBAL_OVERLAY_SELECTOR);
}
