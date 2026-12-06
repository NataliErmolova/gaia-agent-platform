/** Round to tetri (2 decimals) without float drift. */
export const gel = (n: number): number => Math.round(n * 100) / 100;

export const sumGel = (values: number[]): number => gel(values.reduce((a, b) => a + b, 0));
