import { decide, isAdult } from './behavior.ts';
import { countAnimals } from './census.ts';
import { cell } from './cells.ts';
import { blowWind, passWeather, soak, thirstIn } from './climate.ts';
import { passDisaster } from './disasters.ts';
import { burn } from './fire.ts';
import { passIce } from './ice.ts';
import { growPlants } from './nature.ts';
import { Draw, draw, tickKey } from './random.ts';
import { escape, isExposed } from './refuge.ts';
import { SPECIES, TRAITS, isHunter, preyOf, type Species } from './species.ts';
import { Terrain } from './terrain.ts';
import { addAnimal, homesFor, removeAnimal, type Animal, type Cause, type World } from './world.ts';

/** In percent, for each tick that an animal is in the middle of a fire. */
const BURN_CHANCE = 2;

/** Hunters only come where there is this much prey, and climbers where there are so many trees. */
const PREY_FOR_ARRIVALS = 20;
const TREES_FOR_ARRIVALS = 20;
/** Fish, ducks and frogs do not come to a puddle. */
const WATER_FOR_ARRIVALS = 16;
/** Looking for a place to arrive takes some time, so it only happens once in so many ticks. */
const ARRIVAL_PAUSE = 10;
/** What animals need in their winter sleep, in percent. */
const SLEEPERS_NEED = 15;
/** And what they need in the open while there is a blizzard. */
const EXPOSED_NEED = 150;

/** Moves the world on by one tick. */
export function stepWorld(world: World): void {
  world.tick++;
  world.events = [];
  const key = tickKey(world.seed, world.tick);
  // First, because it takes its weather along when it ends.
  passDisaster(world, key);
  passWeather(world, key);
  blowWind(world, key);
  soak(world);
  passIce(world, key);
  burn(world, key);
  growPlants(world, key);
  // Animals that are born in this tick are added to the end, and have their first turn later.
  const count = world.animals.length;
  for (let index = 0; index < count; index++) {
    const animal = world.animals[index] as Animal;
    if (!world.byId.has(animal.id)) continue;
    live(world, key, animal);
    if (!world.byId.has(animal.id)) continue;
    if (world.tick >= animal.until) decide(world, key, animal);
    // Fires and disasters wake up whoever sleeps, eats or looks around.
    else if (animal.from === animal.at && animal.activity !== 'escape') escape(world, key, animal);
  }
  world.animals = world.animals.filter((animal) => world.byId.has(animal.id));
  reportLosses(world);
  receiveArrivals(world, key);
}

/** Grows older and hungrier. Young animals need half as much as adults. */
function live(world: World, key: number, animal: Animal): void {
  const { settings, tick, weather } = world;
  const { lifespan, hunger, thirst, tiredness } = TRAITS[animal.species];
  animal.age++;
  if (isAdult(animal) || tick % 2 === 0) {
    const asleep = animal.activity === 'hibernate';
    const exposed = isExposed(world, animal);
    const need = asleep ? SLEEPERS_NEED : exposed ? EXPOSED_NEED : 100;
    const appetite = isHunter(animal.species) ? settings.appetite : 100;
    const dryness = asleep ? 100 : thirstIn(weather);
    const turn = animal.id + tick;
    animal.food -= share(hunger, Math.trunc((appetite * need) / 100), turn);
    animal.water -= share(
      thirst,
      Math.trunc((settings.thirst * dryness * Math.min(100, need)) / 10_000),
      turn,
    );
    if (!asleep && animal.activity !== 'rest') {
      animal.rest = Math.max(0, animal.rest - tiredness * (exposed ? 2 : 1));
    }
  }
  let cause: Cause | undefined;
  if (animal.age * 100 >= lifespan * settings.lifespan) cause = 'age';
  if (animal.water <= 0) cause = 'thirst';
  if (animal.food <= 0) cause = 'hunger';
  const burning = cell(world.fire, animal.at) > 0 && TRAITS[animal.species].lives !== 'air';
  if (burning && draw(key, animal.id, Draw.burns, 100) < BURN_CHANCE) {
    cause = 'fire';
  }
  if (!cause) return;
  removeAnimal(world, animal);
  const { id, species, at } = animal;
  world.events.push({ kind: 'died', at, id, species, cause });
}

/** A percentage of a small whole number, exact on average over the ticks. */
function share(amount: number, percent: number, turn: number): number {
  const parts = amount * percent;
  const rest = parts % 100;
  return Math.trunc(parts / 100) + ((turn * 37) % 100 < rest ? 1 : 0);
}

/** Tells when the last one of a species has died. */
function reportLosses(world: World): void {
  const lost = new Map<Species, number>();
  for (const event of world.events) {
    if (event.kind === 'died' || event.kind === 'caught') lost.set(event.species, event.at);
  }
  if (lost.size === 0) return;
  const counts = countAnimals(world);
  for (const [species, at] of lost) {
    if (counts[species] === 0) world.events.push({ kind: 'gone', at, species });
  }
}

const countKind = ({ terrain }: World, wanted: number) =>
  terrain.reduce((count, kind) => count + (kind === wanted ? 1 : 0), 0);

/** Lets some animals arrive at the edge of the map after there were too few to have young. */
function receiveArrivals(world: World, key: number): void {
  const { missingSince, tick, width, height } = world;
  const counts = countAnimals(world);
  for (const species of SPECIES) {
    const { arrival, climbs, lives } = TRAITS[species];
    const count = counts[species];
    if (count >= 2) missingSince[species] = -1;
    else if (missingSince[species] < 0) missingSince[species] = tick;
    if (count >= 2 || world.settings.arrivals === 0) continue;
    if (tick % ARRIVAL_PAUSE > 0 || tick - missingSince[species] < arrival.pause) continue;
    const food = preyOf(species).reduce((sum, other) => sum + counts[other], 0);
    if (isHunter(species) && food < PREY_FOR_ARRIVALS) continue;
    if (climbs && countKind(world, Terrain.tree) < TREES_FOR_ARRIVALS) continue;
    const wet = lives === 'water' || lives === 'shore';
    if (wet && countKind(world, Terrain.water) < WATER_FOR_ARRIVALS) continue;

    const all = homesFor(world, species);
    const edge = all.filter((at) => {
      const x = at % width;
      const y = Math.trunc(at / width);
      return x === 0 || y === 0 || x === width - 1 || y === height - 1;
    });
    const gates = edge.length > 0 ? edge : all;
    const gate = gates[draw(key, SPECIES.indexOf(species), Draw.arrival, gates.length)];
    if (gate === undefined) continue;
    const arriving = Math.min(arrival.count, world.capacity - world.animals.length);
    for (let i = 0; i < arriving; i++) addAnimal(world, species, gate, { until: tick + 1 + i * 6 });
    missingSince[species] = -1;
    world.events.push({ kind: 'arrived', at: gate, species, count: arriving });
  }
}
