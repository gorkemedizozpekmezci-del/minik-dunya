import { noUsage, usageSchema, type Usage } from '../../src/together/budget.ts';
import { readKept, type KeptWorld } from '../../src/together/kept.ts';
import type { ObjectState, Rows } from './cloudflare.ts';
import { BROKEN } from './points.ts';

type Sql = ObjectState['storage']['sql'];

const bytesOf = (value: unknown): Uint8Array | null =>
  value instanceof ArrayBuffer ? new Uint8Array(value) : value instanceof Uint8Array ? value : null;

/**
 * Everything that is written down. Each call writes a single row, because those are counted. The keys
 * are numbers, which do not need an index that would be written as well.
 */
export class Store {
  constructor(private readonly sql: Sql) {
    sql.exec('CREATE TABLE IF NOT EXISTS now (id INTEGER PRIMARY KEY, data BLOB, usage TEXT)');
    sql.exec(
      'CREATE TABLE IF NOT EXISTS points (slot INTEGER PRIMARY KEY, time INTEGER, data BLOB)',
    );
  }

  save(data: Uint8Array, usage: Usage): void {
    this.sql.exec('INSERT OR REPLACE INTO now VALUES (0, ?, ?)', data, JSON.stringify(usage));
  }

  savePoint(slot: number, time: number, data: Uint8Array): void {
    this.sql.exec('INSERT OR REPLACE INTO points VALUES (?, ?, ?)', slot, time, data);
  }

  /** From the newest to the oldest, without what could not be read. */
  points(): { slot: number; time: number }[] {
    const rows = this.sql
      .exec('SELECT slot, time FROM points WHERE slot <> ? ORDER BY time DESC', BROKEN)
      .toArray();
    return rows.map(({ slot, time }) => ({ slot: Number(slot), time: Number(time) }));
  }

  async readPoint(time: number): Promise<KeptWorld | null> {
    return await this.read(
      this.sql.exec('SELECT data FROM points WHERE time = ? AND slot <> ?', time, BROKEN),
    );
  }

  usage(now: number): Usage {
    const text = this.sql.exec('SELECT usage FROM now').toArray()[0]?.['usage'];
    try {
      return usageSchema.parse(JSON.parse(String(text)));
    } catch {
      return noUsage(now);
    }
  }

  /** The world of now. If it cannot be read, the newest safe point that can. */
  async load(now: number): Promise<KeptWorld | null> {
    const row = this.sql.exec('SELECT data FROM now').toArray()[0];
    if (!row) return null;
    const packed = bytesOf(row['data']);
    const kept = packed && (await readKept(packed));
    if (kept) return kept;
    if (packed) this.savePoint(BROKEN, now, packed);
    for (const { time } of this.points()) {
      const point = await this.readPoint(time);
      if (point) return point;
    }
    return null;
  }

  private async read(rows: Rows): Promise<KeptWorld | null> {
    const packed = bytesOf(rows.toArray()[0]?.['data']);
    return packed && (await readKept(packed));
  }
}
