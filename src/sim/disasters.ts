import type { Stroke } from './actions.ts';
import { cell } from './cells.ts';
import { seasonAt } from './calendar.ts';
import { WIND_STRENGTHS, bringWeather, isStormy } from './climate.ts';
import { ignite, putOut, watchFire } from './fire.ts';
import { FLOOD_TICKS, drainFlood, endFlood, passFlood, watchHeights } from './flood.ts';
import { watchThaw, watchWater } from './ice.ts';
import { distanceBetween } from './paths.ts';
import { Draw, draw, tickKey } from './random.ts';
import { Terrain, isDry } from './terrain.ts';
import { STEPS, keepsWays, stepFrom, takenCells } from './ways.ts';
import type { Disaster, DisasterKind, World } from './world.ts';

const TICKS: Record<DisasterKind, number> = {
  storm: 600,
  blizzard: 700,
  flood: FLOOD_TICKS,
  tornado: 250,
  quake: 60,
};
/** It rains this long when a flood comes. */
const FLOOD_RAIN = 400;

/** The wind of a storm gets stronger once in so many ticks. */
const GUST_PAUSE = 10;
/** Ticks between two bolts of lightning: at least so many, and up to so many more. */
const BOLT_PAUSE = 30;
const BOLT_CHANCE = 51;
/** So many places are looked at until there is a tree, because lightning likes what is tall. */
const BOLT_TRIES = 6;
/** On ground that is wetter than this, nothing catches fire. That is soon so when it rains. */
const WET = 850;
/** How often a bolt starts a fire where something can burn, in percent. */
const KINDLED = 70;
/** How far such a fire can spread after the rain. */
const BOLT_EMBERS = 24;

/** A tornado moves on by one cell once in so many ticks. */
const PACE = 6;
/** How many of the trees in its way fall, in percent: about so many, never more, and how many at most. */
const FELLED = 40;
const MOST_FELLED = 36;
const FELLED_AT_ONCE = 60;

/** Animals feel a quake up to this far away, and rocks can move there. */
export const QUAKE_REACH = 12;
/** A rock moves at each of these ticks after the beginning. */
const ROCK_TICKS: readonly number[] = [8, 18, 28, 38];
const [CRACKS, CRACK_LENGTH] = [3, 9];
/** Cracks are this deep at first, and get less once in so many ticks. */
export const MAX_CRACK = 100;
const CRACK_PAUSE = 10;

/** By themselves, disasters come at most once in so many ticks, with this chance in percent. */
const NATURE_PAUSE = 300;
const NATURE_CHANCE = 8;
/** None of them comes to a young world, or so soon after another one. */
const FIRST = 3600;
export const QUIET = 3000;
const NATURE = {
  spring: ['flood', 'storm'],
  summer: ['storm', 'tornado', 'quake'],
  autumn: ['storm', 'flood', 'tornado'],
  winter: ['blizzard', 'blizzard', 'quake'],
} as const satisfies Record<string, readonly DisasterKind[]>;

/** Those that are everywhere on the map at once. */
export const isEverywhere = (kind: DisasterKind): boolean => kind !== 'tornado' && kind !== 'quake';

/** Lets a disaster begin. There is only one at a time, so another one ends at once. */
export function startDisaster(world: World, kind: DisasterKind, at: number): Disaster {
  stopDisaster(world);
  const { tick } = world;
  const until = tick + TICKS[kind];
  const disaster: Disaster = {
    kind,
    at,
    since: tick,
    until,
    mark: at,
    marked: tick,
    passed: 0,
    count: 0,
  };
  world.disaster = disaster;
  if (kind === 'storm') bringWeather(world, 'rain', until);
  else if (kind === 'blizzard') bringWeather(world, 'snow', until);
  else if (kind === 'flood') bringWeather(world, 'rain', tick + FLOOD_RAIN);
  else if (kind === 'quake') crack(world, at);
  watchThaw(world);
  watchHeights(world);
  world.events.push({ kind: 'disaster', disaster: kind, at: isEverywhere(kind) ? null : at });
  return disaster;
}

/** Ends a disaster as soon as nature allows: a flood still has to go back. */
export function calmDisaster(world: World): void {
  const { disaster } = world;
  if (!disaster) return;
  if (disaster.kind === 'flood') {
    drainFlood(world);
    endWeather(world, 'flood');
  } else finish(world, disaster);
}

/** Ends a disaster at once, as if it had never been. What it has done to the land stays. */
export function stopDisaster(world: World): void {
  const { disaster } = world;
  if (!disaster) return;
  endFlood(world, false);
  finish(world, disaster);
}

function finish(world: World, { kind, at, count }: Disaster): void {
  if (kind === 'flood') endFlood(world, true);
  if (isEverywhere(kind)) endWeather(world, kind);
  world.disaster = null;
  world.quietUntil = world.tick + QUIET;
  world.events.push({
    kind: 'disasterEnded',
    disaster: kind,
    at: isEverywhere(kind) ? null : at,
    count,
  });
}

/** The weather that came with a disaster also goes with it. */
function endWeather(world: World, kind: DisasterKind): void {
  if (world.weather !== (kind === 'blizzard' ? 'snow' : 'rain')) return;
  bringWeather(world, 'clear', 0);
  watchThaw(world);
}

/** Moves a disaster on by a tick, or lets one begin. */
export function passDisaster(world: World, key: number): void {
  healCracks(world);
  const { disaster } = world;
  if (!disaster) {
    letNatureAct(world, key);
    return;
  }
  const { kind, until } = disaster;
  if (world.tick >= until) {
    finish(world, disaster);
    return;
  }
  if (isStormy(world) && world.tick % GUST_PAUSE === 0) {
    world.windStrength = Math.min(WIND_STRENGTHS - 1, world.windStrength + 1);
  }
  if (kind === 'storm') strike(world, key, disaster);
  else if (kind === 'flood') passFlood(world);
  else if (kind === 'tornado') whirl(world, key, disaster);
  else if (kind === 'quake') shake(world, key, disaster);
}

function letNatureAct(world: World, key: number): void {
  const { tick, settings, quietUntil, blaze, weather } = world;
  if (settings.disasters === 0 || tick < FIRST || tick < quietUntil) return;
  if (tick % NATURE_PAUSE !== NATURE_PAUSE / 2 || blaze || weather === 'drought') return;
  if (draw(key, 0, Draw.disaster, 100) >= NATURE_CHANCE) return;
  const kinds = NATURE[seasonAt(tick)];
  const kind = kinds[draw(key, 1, Draw.disaster, kinds.length)] as DisasterKind;
  startDisaster(world, kind, kind === 'tornado' ? windward(world, key) : somewhere(world, key));
}

const somewhere = ({ terrain }: World, key: number) => draw(key, 2, Draw.disaster, terrain.length);

/** A place at the edge of the map where the wind comes from, not close to a corner. */
function windward({ width, height, windDirection }: World, key: number): number {
  const [dx, dy] = STEPS[windDirection] as (typeof STEPS)[number];
  const along = (size: number, which: number) =>
    Math.trunc(size / 4) + draw(key, which, Draw.disaster, Math.trunc(size / 2));
  const x = dx === 0 ? along(width, 3) : dx > 0 ? 0 : width - 1;
  // With a wind across, it comes from one of the sides.
  const y = dy === 0 || dx !== 0 ? along(height, 4) : dy > 0 ? 0 : height - 1;
  return y * width + x;
}

/** Lightning. It never hurts anyone, but it can start a fire. The rain puts out most of them. */
function strike(world: World, key: number, disaster: Disaster): void {
  const { tick, seed, terrain, moisture } = world;
  const pause = BOLT_PAUSE + draw(tickKey(seed, disaster.marked), 0, Draw.bolt, BOLT_CHANCE);
  if (tick - disaster.marked < pause) return;
  let target = -1;
  for (let i = 1; i <= BOLT_TRIES; i++) {
    const at = draw(key, i, Draw.bolt, terrain.length);
    if (terrain[at] === Terrain.tree) {
      target = at;
      break;
    }
    if (target < 0 && terrain[at] !== Terrain.water) target = at;
  }
  disaster.marked = tick;
  if (target < 0) return;
  disaster.mark = target;
  disaster.count++;
  world.events.push({ kind: 'lightning', at: target });
  if (moisture >= WET || draw(key, 0, Draw.kindle, 100) >= KINDLED) return;
  if (!ignite(world, key, target, BOLT_EMBERS)) return;
  watchFire(world);
  const stroke = strokeOf(world);
  if (stroke) stroke.fire = true;
}

/** A tornado goes with the wind, but not quite straight on, until it leaves the map. */
function whirl(world: World, key: number, disaster: Disaster): void {
  const { tick, windDirection } = world;
  if ((tick - disaster.since) % PACE !== 0) return;
  const turn = draw(key, 0, Draw.whirl, 6);
  const side = turn === 0 ? 1 : turn === 1 ? STEPS.length - 1 : 0;
  const to = stepFrom(world, disaster.at, windDirection + side);
  if (to < 0) {
    finish(world, disaster);
    return;
  }
  const before = disaster.at;
  disaster.at = to;
  for (let direction = -1; direction < STEPS.length; direction++) {
    const at = direction < 0 ? to : stepFrom(world, to, direction);
    // Each tree in the way only has to withstand once.
    if (at >= 0 && distanceBetween(world, before, at) > 1) fell(world, at, disaster);
  }
}

function fell(world: World, at: number, disaster: Disaster): void {
  const { terrain, plants, seed } = world;
  if (terrain[at] !== Terrain.tree) return;
  disaster.passed++;
  if (disaster.count >= FELLED_AT_ONCE) return;
  if ((disaster.count + 1) * 100 > disaster.passed * MOST_FELLED) return;
  if (draw(tickKey(seed, disaster.since), at, Draw.fell, 100) >= FELLED) return;
  const burning = cell(world.fire, at) > 0;
  remember(world, at, Terrain.fallen);
  terrain[at] = Terrain.fallen;
  plants[at] = 0;
  disaster.count++;
  if (!burning) return;
  putOut(world, at);
  watchFire(world);
}

/** Moves a rock now and then, to a place next to it where it is in nobody's way. */
function shake(world: World, key: number, disaster: Disaster): void {
  const { terrain, plants, dug, cracks, ice, fire, tick } = world;
  if (!ROCK_TICKS.includes(tick - disaster.since)) return;
  const taken = takenCells(world, ['land', 'shore']);
  const moves: [from: number, to: number][] = [];
  terrain.forEach((kind, from) => {
    if (kind !== Terrain.rock || distanceBetween(world, disaster.at, from) > QUAKE_REACH) return;
    for (let direction = 0; direction < STEPS.length; direction += 2) {
      const to = stepFrom(world, from, direction);
      if (to < 0 || !isDry(world, to) || terrain[to] === Terrain.bush) continue;
      if (taken.has(to) || cell(fire, to) > 0 || !keepsWays(world, to)) continue;
      moves.push([from, to]);
    }
  });
  const move = moves[draw(key, 0, Draw.rock, Math.max(1, moves.length))];
  if (!move) return;
  const [from, to] = move;
  remember(world, from, Terrain.sand);
  remember(world, to, Terrain.rock);
  terrain[from] = Terrain.sand;
  terrain[to] = Terrain.rock;
  for (const cells of [plants, dug, cracks, ice]) cells[to] = 0;
  disaster.count++;
  watchWater(world);
}

/** Opens some cracks in the ground around a place. They are only to be seen, and in nobody's way. */
function crack(world: World, middle: number): void {
  const key = tickKey(world.seed, world.tick);
  const first = draw(key, 0, Draw.crack, STEPS.length);
  for (let line = 0; line < CRACKS; line++) {
    let at = middle;
    for (let i = 0; i < CRACK_LENGTH && at >= 0; i++) {
      const kind = world.terrain[at];
      if (kind === Terrain.meadow || kind === Terrain.sand) world.cracks[at] = MAX_CRACK;
      const turn = draw(key, line * CRACK_LENGTH + i + 1, Draw.crack, 3) + STEPS.length - 1;
      at = stepFrom(world, at, first + line * 3 + turn);
    }
  }
}

function healCracks({ tick, cracks }: World): void {
  if (tick % CRACK_PAUSE !== 0) return;
  for (let at = 0; at < cracks.length; at++) {
    const depth = cell(cracks, at);
    if (depth > 0) cracks[at] = depth - 1;
  }
}

/** The stroke of the user who has called the disaster of now, if it can still be undone. */
const strokeOf = ({ strokes, disaster }: World): Stroke | undefined =>
  strokes.findLast((stroke) => stroke.disaster !== null && stroke.disaster === disaster);

/** Keeps what a cell was like, so that an undo can bring it back. */
function remember(world: World, at: number, after: number): void {
  const changed = strokeOf(world)?.land;
  if (!changed) return;
  const before = changed.get(at) ?? {
    kind: cell(world.terrain, at),
    plants: cell(world.plants, at),
  };
  changed.set(at, { ...before, after });
}
