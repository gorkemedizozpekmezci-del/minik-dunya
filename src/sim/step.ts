import { decide, escape, isAdult } from './behavior.ts';
import { countAnimals } from './census.ts';
import { cell } from './cells.ts';
import { MAX_ANIMALS } from './limits.ts';
import { burn, growPlants, passWeather, thirstIn } from './nature.ts';
import { Draw, draw, tickKey } from './random.ts';
import { SPECIES, TRAITS, type Species } from './species.ts';
import {
  addAnimal,
  findHomes,
  removeAnimal,
  type Animal,
  type Cause,
  type World,
} from './world.ts';

/** In percent, for each tick that an animal is in the middle of a fire. */
const BURN_CHANCE = 5;

/** Hunters only come where there is this much prey. */
const PREY_FOR_ARRIVALS = 20;

/** Moves the world on by one tick. */
export function stepWorld(world: World): void {
  world.tick++;
  world.events = [];
  const key = tickKey(world.seed, world.tick);
  passWeather(world);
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
    // Fire wakes up whoever sleeps, eats or looks around.
    else if (world.blaze && animal.from === animal.at && animal.activity !== 'escape') {
      escape(world, key, animal);
    }
  }
  world.animals = world.animals.filter((animal) => world.byId.has(animal.id));
  reportLosses(world);
  receiveArrivals(world, key);
}

/** Grows older and hungrier. Young animals need half as much as adults. */
function live(world: World, key: number, animal: Animal): void {
  const { settings, tick, weather } = world;
  const { lifespan, hunger, thirst, tiredness, prey } = TRAITS[animal.species];
  animal.age++;
  if (isAdult(animal) || tick % 2 === 0) {
    animal.food -= prey.length > 0 ? share(hunger, settings.appetite, animal.id + tick) : hunger;
    animal.water -= share(
      thirst,
      Math.trunc((settings.thirst * thirstIn(weather)) / 100),
      animal.id + tick,
    );
    if (animal.activity !== 'rest') animal.rest = Math.max(0, animal.rest - tiredness);
  }
  let cause: Cause | undefined;
  if (animal.age * 100 >= lifespan * settings.lifespan) cause = 'age';
  if (animal.water <= 0) cause = 'thirst';
  if (animal.food <= 0) cause = 'hunger';
  if (cell(world.fire, animal.at) > 0 && draw(key, animal.id, Draw.burns, 100) < BURN_CHANCE) {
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

/** Lets some animals arrive at the edge of the map after there were too few to have young. */
function receiveArrivals(world: World, key: number): void {
  const { missingSince, tick, width, height } = world;
  const counts = countAnimals(world);
  for (const species of SPECIES) {
    const { arrival, prey } = TRAITS[species];
    const count = counts[species];
    if (count >= 2) missingSince[species] = -1;
    else if (missingSince[species] < 0) missingSince[species] = tick;
    if (count >= 2 || world.settings.arrivals === 0) continue;
    if (tick - missingSince[species] < arrival.pause) continue;
    const food = prey.reduce((sum, other) => sum + counts[other], 0);
    if (prey.length > 0 && food < PREY_FOR_ARRIVALS) continue;

    const all = findHomes(world);
    const edge = all.filter((at) => {
      const x = at % width;
      const y = Math.trunc(at / width);
      return x === 0 || y === 0 || x === width - 1 || y === height - 1;
    });
    const gates = edge.length > 0 ? edge : all;
    const gate = gates[draw(key, SPECIES.indexOf(species), Draw.arrival, gates.length)];
    if (gate === undefined) continue;
    const arriving = Math.min(arrival.count, MAX_ANIMALS - world.animals.length);
    for (let i = 0; i < arriving; i++) addAnimal(world, species, gate, { until: tick + i * 6 });
    missingSince[species] = -1;
    world.events.push({ kind: 'arrived', at: gate, species, count: arriving });
  }
}
