export const Z = {
    raised: 1,
    band: 10,
    layover: 20,
    host: 40,
    tray: 50,
    app: 1000,
    layer: 3000,
    step: 10,
    floating: 3000,
    popover: 3100,
    tooltip: 3200,
    drag: 3250,
    toast: 3300,
} as const;
export function layerZ(index: number): number {
    return Z.layer + (index + 1) * Z.step;
}
