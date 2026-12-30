/**
 * The state of the opening world with seed 1 after some ticks, in every browser. If it changes
 * after a release, raise `ENGINE_VERSION` together with it.
 */
export const GOLDEN = [
  { tick: 0, fingerprint: '58c3d957' },
  { tick: 500, fingerprint: '77634702' },
  { tick: 3000, fingerprint: 'fd42b8f1' },
] as const;
