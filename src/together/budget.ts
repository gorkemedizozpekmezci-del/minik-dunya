import { z } from 'zod';

/** What a day of the free plan has, and how much of it this world uses at most. */
const DAY = { requests: 100_000, rows: 100_000, seconds: 101_000 } as const;
/** From here on, visitors can only look on. After that, they have to go. In percent. */
const WATCH_FROM = 85;
const CLOSED_FROM = 95;
/** So many messages that come in cost as much as one request. */
const MESSAGES_PER_REQUEST = 20;

const amount = z.number().min(0).max(1e9);
export const usageSchema = z.strictObject({
  /** Days since 1970. They begin at midnight in Greenwich, like those of Cloudflare. */
  day: z.int().min(0),
  requests: amount,
  rows: amount,
  seconds: amount,
});
export type Usage = z.infer<typeof usageSchema>;

/** `watch` means that nobody can change anything, and `closed` that nobody can stay. */
export type Level = 'open' | 'watch' | 'closed';

const dayOf = (now: number) => Math.floor(now / 86_400_000);

export const noUsage = (now: number): Usage => ({
  day: dayOf(now),
  requests: 0,
  rows: 0,
  seconds: 0,
});

/** Counts what the world uses, so that it can say goodbye before it is cut off. */
export class Budget {
  constructor(private usage: Usage) {}

  save(): Usage {
    return { ...this.usage };
  }

  add(now: number, used: Partial<Record<'requests' | 'messages' | 'rows' | 'seconds', number>>) {
    if (this.usage.day !== dayOf(now)) this.usage = noUsage(now);
    const { requests = 0, messages = 0, rows = 0, seconds = 0 } = used;
    this.usage.requests += requests + messages / MESSAGES_PER_REQUEST;
    this.usage.rows += rows;
    this.usage.seconds += seconds;
  }

  /** How much of the day is used up, in percent: of whatever is the closest to its end. */
  percent(now: number): number {
    if (this.usage.day !== dayOf(now)) return 0;
    const { requests, rows, seconds } = this.usage;
    return 100 * Math.max(requests / DAY.requests, rows / DAY.rows, seconds / DAY.seconds);
  }

  level(now: number): Level {
    const percent = this.percent(now);
    return percent >= CLOSED_FROM ? 'closed' : percent >= WATCH_FROM ? 'watch' : 'open';
  }
}
