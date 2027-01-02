const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** So many safe points there are, one for each hour and one for each day. */
const HOURS = 24;
const DAYS = 7;
/** What was there before the owner went back, so that this can be taken back too. */
export const BEFORE_BACK = 200;
/** A world that could not be read any more. It is kept to find out why. */
export const BROKEN = 300;

/** Which safe points are due. Each slot is used again after a day or a week. */
export function slotsDue(last: number, now: number): number[] {
  const slots: number[] = [];
  const [hour, day] = [Math.floor(now / HOUR), Math.floor(now / DAY)];
  if (hour !== Math.floor(last / HOUR)) slots.push(hour % HOURS);
  if (day !== Math.floor(last / DAY)) slots.push(100 + (day % DAYS));
  return slots;
}
