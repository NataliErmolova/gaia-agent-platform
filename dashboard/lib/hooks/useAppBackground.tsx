// Stand-in for the website's per-space background: the demo has one plain background.
export function useAppBackground(): { selectedBackgroundId: string | null; hasBackground: boolean } {
  return { selectedBackgroundId: null, hasBackground: false };
}
