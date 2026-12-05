export const GLOBAL_OVERLAY = { 'data-global-overlay': 'true' } as const;
const GLOBAL_OVERLAY_SELECTOR = '[data-global-overlay="true"], [data-ai-native-hitl]';
export function isGlobalOverlayTarget(target: EventTarget | null): boolean {
    return target instanceof Element && !!target.closest(GLOBAL_OVERLAY_SELECTOR);
}
