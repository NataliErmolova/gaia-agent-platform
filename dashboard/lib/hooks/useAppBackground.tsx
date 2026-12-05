export function useAppBackground(): {
    selectedBackgroundId: string | null;
    hasBackground: boolean;
} {
    return { selectedBackgroundId: null, hasBackground: false };
}
