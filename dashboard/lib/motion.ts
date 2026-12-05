// Timing for the demo, in seconds. One place so the presentation, the mandate build and the runner stay in step.
export const DURATION = { in: 0.18, out: 0.12 } as const;
export const SPRING = {
  smooth: { type: 'spring', stiffness: 360, damping: 34 },
  snappy: { type: 'spring', stiffness: 520, damping: 32 },
} as const;
export const MANDATE_BUILD = { lead: 0.8, step: 1.3, draw: 0.7, stamp: 0.6 } as const;
export const MANDATE_BUILD_TOTAL_MS = Math.round((MANDATE_BUILD.lead + 6 * MANDATE_BUILD.step + MANDATE_BUILD.stamp) * 1000);
export const ATTENTION_PULSE = { duration: 1.4 } as const;
export const DEMO_POINTER = { travel: 0.9, press: 0.16, linger: 0.7, beat: 1.6 } as const;
export const PRESENTATION = { caption: 5, outro: 4 } as const;
export const CHAPTER_SWAP = { out: 0.28, in: 0.4 } as const;
