export interface SettingRange {
  min: number;
  max: number;
  default: number;
}

const percent = { min: 50, max: 200, default: 100 } as const;

/** What a user can change about the nature of a world, in percent. */
export const SETTINGS = {
  /** How fast grass and berries grow. */
  growth: percent,
  /** How soon animals have young again. */
  breeding: percent,
  /** How fast hunters get hungry. */
  appetite: percent,
  /** How fast animals get thirsty. */
  thirst: percent,
  lifespan: percent,
  /** 1 if some animals arrive from elsewhere after a species is gone, or 0. */
  arrivals: { min: 0, max: 1, default: 1 },
  /** 1 if disasters come by themselves now and then, or 0. */
  disasters: { min: 0, max: 1, default: 1 },
} as const satisfies Record<string, SettingRange>;

export type SettingName = keyof typeof SETTINGS;
export type Settings = Record<SettingName, number>;

export const SETTING_NAMES = Object.keys(SETTINGS) as SettingName[];

/** Whole numbers within the limits, whoever sent them. */
export function limitSettings(settings: Settings): Settings {
  return Object.fromEntries(
    SETTING_NAMES.map((name) => {
      const { min, max } = SETTINGS[name];
      return [name, Math.min(max, Math.max(min, Math.trunc(settings[name])))];
    }),
  ) as Settings;
}

export const DEFAULT_SETTINGS = Object.fromEntries(
  SETTING_NAMES.map((name) => [name, SETTINGS[name].default]),
) as Settings;
