/**
 * Lets the ready-made worlds run with several seeds, and counts in how many of them every species
 * lives on. Nobody arrives from elsewhere, except in the world that starts empty.
 *
 *     npm run test:balance                                     5 seeds, 20 minutes each
 *     npm run test:balance -- --seeds=20 --minutes=60          a long check
 *     npm run test:balance -- --from=21 --world=woods          other seeds, one world, which
 *                                                              may also be one of version 2.0.0
 *     npm run test:balance -- --arrivals                       animals may arrive, as in the app
 *     npm run test:balance -- --disaster                       a drought with a large fire after 3 minutes,
 *                                                              then every 5 minutes another disaster, and
 *                                                              animals may arrive as in the app
 *
 * Disasters also come by themselves in all of them, as in the app.
 */
import { once } from 'node:events';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import {
  DISASTERS,
  SPECIES,
  TRAITS,
  TICKS_PER_SECOND,
  WORLD_SIZES,
  applyAction,
  countAnimals,
  createWorld,
  stepWorld,
  type Species,
  type World,
} from '../src/sim/index.ts';
import { NEW_WORLDS, WORLD_IDS, readyWorld, type WorldId } from '../src/worlds/index.ts';

/** Out of 100 worlds: where all species live on, and where the four of version 1 do. */
const REQUIRED = { alone: 75, arrivals: 95 } as const;
const REQUIRED_OF_FIRST = 90;
const FIRST = ['rabbit', 'deer', 'fox', 'wolf'] as const satisfies readonly Species[];

interface Job {
  id: WorldId;
  seed: number;
  minutes: number;
  disaster: boolean;
  arrivals: boolean;
}

interface Outcome extends Job {
  /** Those that should be there and are not. */
  missing: Species[];
  summary: string;
}

const startsEmpty = (id: WorldId) => id === 'plain' || id === 'empty';
/** No climber comes to a world without trees. */
const isExpected = (species: Species, id: WorldId) => !startsEmpty(id) || !TRAITS[species].climbs;

const MINUTE = 60 * TICKS_PER_SECOND;
const FIRST_DISASTER = 3 * MINUTE;
const DISASTER_PAUSE = 5 * MINUTE;
/** First a drought with a fire, then all of the others, one after the other. */
function strike(world: World, size: keyof typeof WORLD_SIZES): void {
  const { width, height } = WORLD_SIZES[size];
  const turn = (world.tick - FIRST_DISASTER) / DISASTER_PAUSE;
  if (turn < 0 || !Number.isInteger(turn)) return;
  const disaster = DISASTERS[(turn - 1) % DISASTERS.length];
  if (turn > 0 && disaster) {
    const at = Math.trunc(height / 2) * width + Math.trunc(width / 2);
    applyAction(world, { kind: 'disaster', disaster, at });
    return;
  }
  const places = [1, 2, 3, 4, 5].map(
    (part) => Math.trunc(height / 2) * width + Math.trunc((width * part) / 6),
  );
  applyAction(world, { kind: 'weather', weather: 'drought' });
  applyAction(world, { kind: 'brush', brush: 'fire', size: 3, stroke: 1, places });
}

function run(job: Job): Outcome {
  const { id, seed, minutes, disaster } = job;
  const setup = readyWorld(id, seed);
  const arrivals = startsEmpty(id) || disaster || job.arrivals ? 1 : 0;
  const world = createWorld({ ...setup, settings: { ...setup.settings, arrivals } });
  const ranges = SPECIES.map((species) => ({ species, min: Infinity, max: 0, lost: 0 }));
  const ticks = minutes * 60 * TICKS_PER_SECOND;
  while (world.tick < ticks) {
    if (disaster) strike(world, setup.size);
    stepWorld(world);
    const counts = countAnimals(world);
    for (const range of ranges) {
      const count = counts[range.species];
      range.min = Math.min(range.min, count);
      range.max = Math.max(range.max, count);
      if (count === 0) range.lost ||= world.tick;
      else range.lost = 0;
    }
  }
  const counts = countAnimals(world);
  const summary = ranges.map(({ species, min, max, lost }) => {
    const gone = `gone after ${Math.round(lost / 60 / TICKS_PER_SECOND)} min`;
    const end = max === 0 ? 'never there' : lost > 0 ? gone : '';
    return `${species} ${min}-${max} → ${end || counts[species]}`;
  });
  const missing = SPECIES.filter((species) => isExpected(species, id) && counts[species] === 0);
  return { ...job, missing, summary: summary.join(' | ') };
}

async function main() {
  const { values } = parseArgs({
    options: {
      from: { type: 'string', default: '1' },
      seeds: { type: 'string', default: '5' },
      minutes: { type: 'string', default: '20' },
      world: { type: 'string' },
      disaster: { type: 'boolean', default: false },
      arrivals: { type: 'boolean', default: false },
    },
  });
  const ids =
    values.world === undefined ? NEW_WORLDS : WORLD_IDS.filter((id) => id === values.world);
  const jobs = ids.flatMap((id) =>
    Array.from({ length: Number(values.seeds) }, (_, index) => ({
      id,
      seed: Number(values.from) + index,
      minutes: Number(values.minutes),
      disaster: values.disaster,
      arrivals: values.arrivals,
    })),
  );
  const outcomes: Outcome[] = [];
  const total = jobs.length;
  const threads = Math.min(total, Math.max(1, Math.ceil(availableParallelism() / 2)));
  await Promise.all(
    Array.from({ length: threads }, async () => {
      const worker = new Worker(new URL(import.meta.url));
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        worker.postMessage(job);
        // Rejects if the worker fails.
        const [outcome] = (await once(worker, 'message')) as [Outcome];
        outcomes.push(outcome);
      }
      await worker.terminate();
    }),
  );
  const count = (all: Outcome[], species: readonly Species[]) =>
    all.filter(({ missing }) => !missing.some((lost) => species.includes(lost))).length;
  for (const id of ids) {
    const all = outcomes.filter((outcome) => outcome.id === id).sort((a, b) => a.seed - b.seed);
    for (const { seed, missing, summary } of all) {
      console.log(`${id} ${seed} ${missing.length === 0 ? 'alive' : 'LOST '} ${summary}`);
    }
    console.log(`${id}: ${count(all, SPECIES)} of ${all.length}\n`);
  }
  for (const species of SPECIES) {
    const expected = outcomes.filter(({ id }) => isExpected(species, id));
    console.log(`${species}: ${count(expected, [species])} of ${expected.length}`);
  }
  const [all, first] = [count(outcomes, SPECIES), count(outcomes, FIRST)];
  console.log(
    `${all} of ${total} worlds kept all species that can live there, ${first} kept ${FIRST.join(', ')}`,
  );
  const required = REQUIRED[values.arrivals || values.disaster ? 'arrivals' : 'alone'];
  const enough = all * 100 >= total * required && first * 100 >= total * REQUIRED_OF_FIRST;
  process.exitCode = total > 0 && enough ? 0 : 1;
}

if (isMainThread) await main();
else parentPort?.on('message', (job: Job) => parentPort?.postMessage(run(job)));
