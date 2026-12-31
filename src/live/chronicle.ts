import {
  TRAITS,
  SPECIES,
  type Cause,
  type DisasterKind,
  type Season,
  type Species,
  type Weather,
  type WorldEvent,
} from '../sim/index.ts';

/** A note about something that happened. */
export type Note =
  | { kind: 'arrived'; species: Species; count: number }
  | { kind: 'gone'; species: Species }
  /** The first young of a species in this world. */
  | { kind: 'firstborn'; species: Species; mother: number }
  /** There have never been so many. */
  | { kind: 'many'; species: Species; count: number }
  /** About the animal that is followed. */
  | { kind: 'young'; mother: number; count: number }
  /** The same for a flock, which gets another one instead of young. */
  | { kind: 'split'; mother: number }
  | { kind: 'died'; id: number; cause: Cause }
  | { kind: 'caught'; id: number; hunter: Species }
  | { kind: 'weather'; weather: Weather }
  | { kind: 'season'; season: Season }
  | { kind: 'fire' }
  | { kind: 'fireEnded'; count: number }
  | { kind: 'disaster'; disaster: DisasterKind }
  /** How many bolts there were, or how many cells, trees or rocks it has changed. */
  | { kind: 'disasterEnded'; disaster: DisasterKind; count: number };

export interface Entry {
  id: number;
  tick: number;
  /** The cell where it was, or `null` if it was everywhere. */
  at: number | null;
  note: Note;
}

/** What is saved of a chronicle. */
export interface ChronicleState {
  entries: readonly Omit<Entry, 'id'>[];
  /** The species that have had young. */
  firstborn: readonly Species[];
  /** The most that there have been of each. */
  most: Readonly<Record<Species, number>>;
}

export function startChronicle(counts: Readonly<Record<Species, number>>): ChronicleState {
  return { entries: [], firstborn: [], most: { ...counts } };
}

/** Older notes are forgotten. */
export const MAX_ENTRIES = 100;
/** How many animals of a species are worth a note. */
const CROWDS = [50, 100, 150, 200, 300, 400, 500];

/** Picks what is worth telling out of all that happens in a world. */
export class Chronicle {
  /** From the newest to the oldest. Always a new array after a change. */
  entries: readonly Entry[];
  private nextId: number;
  private readonly firstborn: Set<Species>;
  private readonly most: Record<Species, number>;

  constructor({ entries, firstborn, most }: ChronicleState) {
    this.entries = entries.map((entry, index) => ({ ...entry, id: entries.length - index }));
    this.nextId = entries.length + 1;
    this.firstborn = new Set(firstborn);
    this.most = { ...most };
  }

  save(): ChronicleState {
    return {
      entries: this.entries.map(({ tick, at, note }) => ({ tick, at, note })),
      firstborn: [...this.firstborn],
      most: { ...this.most },
    };
  }

  /** `followed` is the id of the animal on the card, or 0. */
  add(
    tick: number,
    events: readonly WorldEvent[],
    counts: Record<Species, number>,
    followed: number,
  ): void {
    const added: Entry[] = [];
    const write = (note: Note, at: number | null = null) => {
      added.unshift({ id: this.nextId++, tick, at, note });
    };
    for (const event of events) {
      switch (event.kind) {
        case 'arrived':
          write({ kind: 'arrived', species: event.species, count: event.count }, event.at);
          break;
        case 'gone':
          write({ kind: 'gone', species: event.species }, event.at);
          break;
        case 'born': {
          const { species, mother, count, at } = event;
          const birth: Note = TRAITS[species].flock
            ? { kind: 'split', mother }
            : { kind: 'young', mother, count };
          if (mother === followed) write(birth, at);
          else if (!this.firstborn.has(species)) write({ kind: 'firstborn', species, mother }, at);
          this.firstborn.add(species);
          const crowd = CROWDS.findLast((size) => size <= counts[species]) ?? 0;
          if (crowd > this.most[species]) {
            write({ kind: 'many', species, count: crowd }, at);
            this.most[species] = crowd;
          }
          break;
        }
        case 'died':
          if (event.id === followed) {
            write({ kind: 'died', id: event.id, cause: event.cause }, event.at);
          }
          break;
        case 'caught':
          if (event.id === followed) {
            write({ kind: 'caught', id: event.id, hunter: event.hunter }, event.at);
          }
          break;
        case 'weather':
          // Rain comes and goes. Only the end of a drought is worth a note.
          if (event.weather !== 'clear' || event.before === 'drought') {
            write({ kind: 'weather', weather: event.weather });
          }
          break;
        case 'season':
          write({ kind: 'season', season: event.season });
          break;
        case 'fire':
          write({ kind: 'fire' }, event.at);
          break;
        case 'fireEnded':
          write({ kind: 'fireEnded', count: event.count }, event.at);
          break;
        case 'disaster':
          write({ kind: 'disaster', disaster: event.disaster }, event.at);
          break;
        case 'disasterEnded':
          write({ kind: 'disasterEnded', disaster: event.disaster, count: event.count }, event.at);
          break;
        case 'lightning':
        case 'removed':
      }
    }
    for (const species of SPECIES) {
      this.most[species] = Math.max(this.most[species], counts[species]);
    }
    if (added.length > 0) this.entries = [...added, ...this.entries].slice(0, MAX_ENTRIES);
  }
}
