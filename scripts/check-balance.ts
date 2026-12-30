/**
 * Lets the ready-made worlds run with several seeds, and counts in how many of them every species
 * lives on. Nobody arrives from elsewhere, except in the world that starts empty.
 *
 *     npm run test:balance                                     5 seeds, 20 minutes each
 *     npm run test:balance -- --seeds=20 --minutes=60          a long check
 *     npm run test:balance -- --from=21 --world=forest         other seeds, one world
 *     npm run test:balance -- --disaster                       a drought with a large fire after 3 minutes,
 *                                                              and animals may arrive as in the app
 */
import { once } from 'node:events';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import {
  SPECIES,
  TICKS_PER_SECOND,
  WORLD_SIZES,
  applyAction,
  countAnimals,
  createWorld,
  stepWorld,
  type World,
} from '../src/sim/index.ts';
import { WORLD_IDS, readyWorld, type WorldId } from '../src/worlds/index.ts';

/** Out of 100 worlds. */
const REQUIRED = 90;

interface Job {
  id: WorldId;
  seed: number;
  minutes: number;
  disaster: boolean;
}

interface Outcome extends Job {
  alive: boolean;
  summary: string;
}

const DISASTER = 3 * 60 * TICKS_PER_SECOND;
function strike(world: World, size: keyof typeof WORLD_SIZES): void {
  const { width, height } = WORLD_SIZES[size];
  const places = [1, 2, 3, 4, 5].map(
    (part) => Math.trunc(height / 2) * width + Math.trunc((width * part) / 6),
  );
  applyAction(world, { kind: 'weather', weather: 'drought' });
  applyAction(world, { kind: 'brush', brush: 'fire', size: 3, stroke: 1, places });
}

function run({ id, seed, minutes, disaster }: Job): Outcome {
  const setup = readyWorld(id, seed);
  const arrivals = id === 'empty' || disaster ? 1 : 0;
  const world = createWorld({ ...setup, settings: { ...setup.settings, arrivals } });
  const ranges = SPECIES.map((species) => ({ species, min: Infinity, max: 0, lost: 0 }));
  const ticks = minutes * 60 * TICKS_PER_SECOND;
  while (world.tick < ticks) {
    if (disaster && world.tick === DISASTER) strike(world, setup.size);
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
    const end = lost > 0 ? `gone after ${Math.round(lost / 60 / TICKS_PER_SECOND)} min` : '';
    return `${species} ${min}-${max} → ${end || counts[species]}`;
  });
  const alive = SPECIES.every((species) => counts[species] > 0);
  return { id, seed, minutes, disaster, alive, summary: summary.join(' | ') };
}

async function main() {
  const { values } = parseArgs({
    options: {
      from: { type: 'string', default: '1' },
      seeds: { type: 'string', default: '5' },
      minutes: { type: 'string', default: '20' },
      world: { type: 'string' },
      disaster: { type: 'boolean', default: false },
    },
  });
  const ids = WORLD_IDS.filter((id) => values.world === undefined || id === values.world);
  const jobs = ids.flatMap((id) =>
    Array.from({ length: Number(values.seeds) }, (_, index) => ({
      id,
      seed: Number(values.from) + index,
      minutes: Number(values.minutes),
      disaster: values.disaster,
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
  for (const id of ids) {
    const all = outcomes.filter((outcome) => outcome.id === id).sort((a, b) => a.seed - b.seed);
    for (const { seed, alive, summary } of all) {
      console.log(`${id} ${seed} ${alive ? 'alive' : 'LOST '} ${summary}`);
    }
    console.log(`${id}: ${all.filter(({ alive }) => alive).length} of ${all.length}\n`);
  }
  const alive = outcomes.filter((outcome) => outcome.alive).length;
  console.log(`${alive} of ${total} worlds kept all species`);
  process.exitCode = total > 0 && alive * 100 >= total * REQUIRED ? 0 : 1;
}

if (isMainThread) await main();
else parentPort?.on('message', (job: Job) => parentPort?.postMessage(run(job)));
