import { z } from 'zod';
import {
  MAX_ANIMALS,
  MAX_SEED,
  SETTINGS,
  SETTING_NAMES,
  WORLD_SIZES,
  forSpecies,
  type SettingName,
  type WorldSize,
} from '../sim/index.ts';

/** Why something from elsewhere cannot be used. */
export type Problem = 'broken' | 'newer' | 'large';
export type Reading<T> = { ok: true; value: T } | { ok: false; problem: Problem };
export const failed = (problem: Problem): { ok: false; problem: Problem } => ({
  ok: false,
  problem,
});

export const wholeNumber = (min: number, max: number) => z.int().min(min).max(max);

export const settingsSchema = z.strictObject(
  Object.fromEntries(
    SETTING_NAMES.map((name) => [name, wholeNumber(SETTINGS[name].min, SETTINGS[name].max)]),
  ) as Record<SettingName, z.ZodInt>,
);
export const countsSchema = z.strictObject(forSpecies(() => wholeNumber(0, MAX_ANIMALS)));
export const seedSchema = wholeNumber(0, MAX_SEED);
export const sizeSchema = z.enum(Object.keys(WORLD_SIZES) as [WorldSize, ...WorldSize[]]);
/** Rules or a format of a later version would not be understood. */
export const versionSchema = wholeNumber(1, 1_000_000);
