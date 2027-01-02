import { describe, expect, it } from 'vitest';
import { inOrder } from './order.ts';

const wait = (pause: number) => new Promise((resolve) => setTimeout(resolve, pause));

describe('a queue', () => {
  it('never lets a short message overtake a long one', async () => {
    const done: number[] = [];
    const add = inOrder(
      async (pause: number) => {
        if (pause > 0) await wait(pause);
        return pause;
      },
      (pause) => done.push(pause),
      () => done.push(-1),
    );
    [20, 0, 5, 0].forEach(add);
    await wait(60);
    expect(done).toEqual([20, 0, 5, 0]);
  });

  it('goes on after anything that fails, in the work or afterwards', async () => {
    const seen: string[] = [];
    const add = inOrder(
      (what: string) => {
        if (what === 'throws') throw new Error(what);
        return what === 'rejects' ? Promise.reject(new Error(what)) : what;
      },
      (what) => {
        // As when a connection closes just before something is sent.
        if (what === 'closed') throw new Error(what);
        seen.push(what);
      },
      (error) => {
        seen.push(`failed: ${(error as Error).message}`);
        if ((error as Error).message === 'throws') throw new Error('even this');
      },
    );
    ['one', 'throws', 'two', 'rejects', 'three', 'closed', 'four'].forEach(add);
    await wait(20);
    expect(seen).toEqual([
      'one',
      'failed: throws',
      'failed: even this',
      'two',
      'failed: rejects',
      'three',
      'failed: closed',
      'four',
    ]);
  });
});
