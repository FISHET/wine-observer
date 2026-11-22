/**
 * Options you can change without touching the code, from data/settings.json.
 * The server re-reads it on each request, so an edit shows on the next page
 * load. It may later be edited in the app instead.
 *
 * Every option has a default, so the file can leave out any it doesn't
 * change, or be missing altogether. An option the app doesn't know is an
 * error rather than ignored, so a typo doesn't quietly do nothing.
 */
import { DataFileError } from './dataFile.ts';

export const SETTINGS_FILE = 'settings.json';

export type Settings = {
  ratings: {
    /** The fewest scored wines a style, region or grape needs before it's ranked. */
    minWines: number;
  };
};

export const DEFAULT_SETTINGS: Settings = {
  ratings: { minWines: 10 },
};

const EXAMPLE = '{ "ratings": { "minWines": 10 } }';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function whole(value: unknown, path: string, min: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min) {
    throw new DataFileError(
      `data/${SETTINGS_FILE}: ${path} should be a whole number of at least ${min}, not ${JSON.stringify(value)}.`,
    );
  }
  return value;
}

function onlyKnown(object: Record<string, unknown>, known: readonly string[], path: string): void {
  for (const key of Object.keys(object)) {
    if (!known.includes(key)) {
      const where = path ? ` in ${path}` : '';
      throw new DataFileError(
        `data/${SETTINGS_FILE}: there's no setting "${key}"${where}. Known: ${known.join(', ')}.`,
      );
    }
  }
}

export function parseSettings(json: string): Settings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new DataFileError(
      `data/${SETTINGS_FILE} is not valid JSON: ${(error as Error).message}. It should look like ${EXAMPLE}.`,
    );
  }
  if (!isObject(parsed)) {
    throw new DataFileError(`data/${SETTINGS_FILE} should be an object, like ${EXAMPLE}.`);
  }
  onlyKnown(parsed, ['ratings'], '');

  const ratings = parsed.ratings ?? {};
  if (!isObject(ratings)) {
    throw new DataFileError(`data/${SETTINGS_FILE}: ratings should be an object, like ${EXAMPLE}.`);
  }
  onlyKnown(ratings, ['minWines'], 'ratings');

  return {
    ratings: {
      minWines:
        ratings.minWines === undefined
          ? DEFAULT_SETTINGS.ratings.minWines
          : whole(ratings.minWines, 'ratings.minWines', 1),
    },
  };
}
