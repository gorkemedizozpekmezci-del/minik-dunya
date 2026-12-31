/** What a random number is for. Two purposes never share a number. */
export const Draw = {
  map: 1,
  startPlants: 2,
  growth: 3,
  startPlace: 4,
  startAge: 5,
  startNeed: 6,
  direction: 7,
  pause: 8,
  pauseLength: 9,
  destination: 10,
  catch: 11,
  litter: 12,
  arrival: 13,
  regrowth: 14,
  burning: 15,
  spread: 16,
  quench: 17,
  burns: 18,
  placedAge: 19,
  planting: 20,
  shower: 21,
  wind: 22,
  snow: 23,
  ice: 24,
  genes: 25,
  parent: 26,
  mutation: 27,
  bury: 28,
  sprout: 29,
  sprouting: 30,
  reeds: 31,
  perch: 32,
  sow: 33,
  disaster: 34,
  bolt: 35,
  kindle: 36,
  height: 37,
  whirl: 38,
  fell: 39,
  rock: 40,
  crack: 41,
  thrown: 42,
} as const;

function mix(hash: number, value: number): number {
  let h = Math.imul(hash ^ value, 0x9e37_79b1);
  h = Math.imul(h ^ (h >>> 15), 0x85eb_ca6b);
  return h ^ (h >>> 13);
}

/** All random numbers of one tick start from this key. */
export function tickKey(seed: number, tick: number): number {
  return mix(mix(0x2545_f491, seed), tick);
}

/**
 * A whole number from 0 up to, but not including, `bound`.
 *
 * It is worked out from what it is for, not taken from a sequence. So no animal or cell changes the
 * random numbers of another one.
 */
export function draw(key: number, who: number, purpose: number, bound: number): number {
  let h = mix(mix(key, purpose), who);
  h = Math.imul(h ^ (h >>> 16), 0xc2b2_ae35);
  return ((h ^ (h >>> 16)) >>> 0) % bound;
}
