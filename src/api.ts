/**
 * The cellar API.
 *
 * Written as connect-style middleware so the same handler runs inside the Vite
 * dev server and inside the standalone server (src/server.ts), rather than
 * having a dev path and a production path that can drift apart.
 *
 *   GET  /api/cellar      the parsed cellar, when it was last synced, and the
 *                         nightly sync's status (null under the dev server)
 *   POST /api/sync        pull the cellar (List) from CellarTracker
 *   GET  /api/consumed       every wine drunk or tasted, from CellarTracker and
 *                            the Vivino export (data/vivino.csv) if present
 *   POST /api/consumed/sync  pull Consumed, Notes and Purchase from CellarTracker
 *   GET  /api/scores         every tasting, one line each, from both apps
 *   POST /api/scores/sync    pull the same tables as /api/consumed/sync
 *   GET  /api/settings       the options in data/settings.json, defaults filled in
 *   PUT  /api/storage/racks/:id    add or change a rack (name, size, column labels)
 *   PUT  /api/storage/fridges/:id  add or change a fridge (shelves, zones, humidity)
 *   PUT  /api/storage/bonds/:id    add or rename a bond account
 *   PUT  /api/storage/bonds/:id/en-primeur/:wineId     mark a wine there en primeur,
 *                                  with { expected: "Spring 2027" | null }
 *   DELETE /api/storage/bonds/:id/en-primeur/:wineId  mark it arrived
 *   POST /api/storage/bonds/:id/cases/:caseId/split  split a case in bond into its bottles
 *   POST /api/storage/bonds/:id/add  put unplaced bottles in bond: { wineId, count,
 *                                  asCase, enPrimeur, expected }
 *   POST /api/storage/remove       take bottles out of storage, as when drunk:
 *                                  { places: [...] }, rack, fridge or bond places
 *   POST /api/storage/move         move a bottle between rack slots and fridge shelves:
 *                                  { from, to }, each a Place (see storage.ts); a filled
 *                                  destination swaps
 *   POST /api/storage/racks/:id/move  move a bottle within a rack: { from, to }, each
 *                                  { column, position }; an occupied destination swaps
 *                                  All three write data/storage.json and return the new storage.
 *
 * Either sync takes ?force=1 to ignore the freshness limit.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { CellarTrackerError, type Credentials, type Table } from './cellartracker.ts';
import { basename, join } from 'node:path';

import {
  consumedTotals,
  consumedValue,
  mergeWines,
  unmappedRegions,
  unmappedStyles,
  type ConsumedTotals,
  type ConsumedValue,
  type ConsumedWine,
} from './consumed.ts';
import { buildTastings, scoresTotals, type ScoresTotals, type Tasting } from './scores.ts';
import { DEFAULT_SETTINGS, parseSettings, SETTINGS_FILE, type Settings } from './settings.ts';
import { DataFileError, GRAPE_STYLES_FILE, parseGrapeStyles } from './grapeStyles.ts';
import { groupRegion, parseRegions, REGIONS_FILE } from './regions.ts';
import { buildEntries, fillProducers, parseConsumed, parseNotes, parseProducers } from './notes.ts';
import { parseVivino, VIVINO_FILE, WISHLIST_FILE } from './vivino.ts';
import type { NightlyStatus } from './nightly.ts';
import { CELLAR_TABLES, CONSUMED_TABLES, SCORES_TABLES } from './pageTables.ts';
import {
  createSyncer,
  credentialsFromEnv,
  filePath,
  lastSyncedAt,
  MINIMUM_AGE_MS,
  MissingCredentialsError,
  type SyncOutcome,
  type Syncer,
} from './sync.ts';
import {
  addToBond,
  clearEnPrimeur,
  EMPTY_STORAGE,
  moveBottle,
  moveInRack,
  overPlaced,
  parseStorage,
  removeBottles,
  saveBond,
  saveFridge,
  saveRack,
  serialiseStorage,
  setEnPrimeur,
  splitCase,
  STORAGE_FILE,
  StorageError,
  unassignedBottles,
  type Drunk,
  type Storage,
  type StorageProblem,
} from './storage.ts';
import { parseCellar, totals, type CellarTotals, type Wine } from './wine.ts';

/** What every page that shows synced data needs to explain its freshness. */
export type SyncedPage = {
  /** ISO timestamp of the stalest synced table behind the page; null if none ever has. */
  lastSyncedAt: string | null;
  /** Per table, so a nightly failure can be cleared once that table is fixed. */
  syncedAt: Partial<Record<Table, string | null>>;
  /** How long a sync is held off for, so the UI can explain the wait. */
  minimumAgeMs: number;
  /** Null when nothing is scheduled, as under the Vite dev server. */
  nightly: NightlyStatus | null;
};

export type Cellar = SyncedPage & {
  wines: Wine[];
  totals: CellarTotals;
  /** The racks and where each bottle sits in them, from data/storage.json. */
  storage: Storage;
  /** Wines with more bottles placed than in stock. */
  storageProblems: StorageProblem[];
};

export type ConsumedData = SyncedPage & {
  wines: ConsumedWine[];
  totals: ConsumedTotals;
  /** The average value of the bottles drunk that CellarTracker has a valuation for. */
  value: ConsumedValue;
  /** Check-ins read from the Vivino export, or null when there is none. */
  vivinoCheckIns: number | null;
  /** Vivino rows skipped because they don't say which wine it was. */
  vivinoUnidentified: number;
  /**
   * Vivino rows dropped as wishlist entries, or null when there's no
   * wishlist export to check against.
   */
  vivinoWishlisted: number | null;
  /** Vivino styles still to add to data/grape-styles.json. */
  unmappedStyles: string[];
  /** Regions not yet in data/regions.json, as "Region (Country)", most drunk first. */
  unmappedRegions: string[];
};

export type ScoresData = SyncedPage & {
  tastings: Tasting[];
  totals: ScoresTotals;
  /** Check-ins read from the Vivino export, or null when there is none. */
  vivinoCheckIns: number | null;
  /** Vivino check-ins left out because they have no rating and no review. */
  vivinoUnrated: number;
};

export type OutcomeBody = { status: 'synced'; records: number } | { status: 'skipped'; ageMs: number };

export type SyncResponse<Page extends SyncedPage = Cellar> = Page & { outcome: OutcomeBody };

/**
 * One outcome for a sync of several tables. It counts as synced if any table
 * was fetched. Only when all were skipped is it a skip, and then the wait is
 * until the most recently synced one is due again.
 */
export function combineOutcomes(outcomes: readonly SyncOutcome[]): OutcomeBody {
  const synced = outcomes.filter((o) => o.status === 'synced');
  if (synced.length > 0) {
    return { status: 'synced', records: synced.reduce((sum, o) => sum + o.records, 0) };
  }
  const ages = outcomes.map((o) => (o.status === 'skipped' ? o.ageMs : 0));
  return { status: 'skipped', ageMs: Math.min(...ages) };
}

export type ApiOptions = {
  dataDir: string;
  /**
   * Built-in copies of the hand-maintained JSON (regions, grape styles,
   * settings), read when dataDir has no copy of its own. The Docker image bakes
   * the repo's data/*.json in here, so the server's data folder needs only the
   * CSVs. A file in dataDir replaces its default whole; nothing is merged.
   */
  defaultsDir?: string;
  minimumAgeMs?: number;
  fetchImpl?: typeof fetch;
  /**
   * Read afresh on each sync, rather than captured at startup, so correcting
   * .env.local doesn't need a restart. Overridable for tests.
   */
  credentials?: () => Credentials;
  /**
   * The process's shared syncer, so the API and the nightly job share one lock
   * per table. One is made from the options above when not given.
   */
  syncer?: Syncer;
  nightly?: () => NightlyStatus | null;
};

type Next = (error?: unknown) => void;

export function createApi(options: ApiOptions) {
  const {
    dataDir,
    defaultsDir,
    minimumAgeMs = MINIMUM_AGE_MS,
    fetchImpl,
    credentials = () => credentialsFromEnv(),
    nightly = () => null,
  } = options;
  const syncer = options.syncer ?? createSyncer({ dataDir, credentials, minimumAgeMs, fetchImpl });

  /** Reads each table, or null for one never synced. */
  async function readTables(tables: readonly Table[]) {
    return Promise.all(
      tables.map(async (table) => {
        const path = filePath(dataDir, table);
        const syncedAt = await lastSyncedAt(path);
        return { table, syncedAt, csv: syncedAt ? await readFile(path, 'utf8') : null };
      }),
    );
  }

  /** The freshness fields. A page is as stale as its stalest synced table. */
  function freshness(tables: { table: Table; syncedAt: Date | null }[]): SyncedPage {
    const dates = tables.flatMap((t) => (t.syncedAt ? [t.syncedAt] : []));
    const stalest = dates.reduce<Date | null>((min, d) => (min && min < d ? min : d), null);

    return {
      lastSyncedAt: stalest?.toISOString() ?? null,
      syncedAt: Object.fromEntries(tables.map((t) => [t.table, t.syncedAt?.toISOString() ?? null])),
      minimumAgeMs,
      nightly: nightly(),
    };
  }

  async function readCellar(): Promise<Cellar> {
    const tables = await readTables(CELLAR_TABLES);
    const regions = await readRegions();
    const wines = (tables[0]?.csv ? parseCellar(tables[0].csv) : []).map((wine) => ({
      ...wine,
      ...groupRegion(wine, regions),
    }));
    const storage = await readStorage();
    // On order counts too: en primeur wine sits in bond before it's in stock.
    const held = new Map<string, number>();
    for (const wine of wines) held.set(wine.id, (held.get(wine.id) ?? 0) + wine.inStock + wine.pending);
    return {
      ...freshness(tables),
      wines,
      totals: totals(wines),
      storage,
      storageProblems: overPlaced(storage, held, await readDrunk()),
    };
  }

  /**
   * What CellarTracker's Consumed table (synced with the consumed page, and
   * nightly) says was drunk, by iWine: so a bottle still placed but gone from
   * stock can be shown as drunk, with when. Empty before the first sync.
   */
  async function readDrunk(): Promise<Map<string, Drunk>> {
    const csv = await readOptional(basename(filePath(dataDir, 'Consumed')));
    const drunk = new Map<string, Drunk>();
    for (const bottle of csv === null ? [] : parseConsumed(csv)) {
      const seen = drunk.get(bottle.wineId);
      const name = `${bottle.wine} ${bottle.isNonVintage ? 'NV' : (bottle.vintage ?? '')}`.trim();
      const later = !seen?.lastDate || (bottle.date !== null && bottle.date > seen.lastDate);
      drunk.set(bottle.wineId, {
        count: (seen?.count ?? 0) + 1,
        lastDate: later ? bottle.date : seen.lastDate,
        name,
        style: bottle.style,
      });
    }
    return drunk;
  }

  /** The racks and placements; none until the first rack is saved. */
  async function readStorage(): Promise<Storage> {
    const json = await readOptional(STORAGE_FILE);
    return json === null ? EMPTY_STORAGE : parseStorage(json);
  }

  /**
   * Edits to storage run one at a time, so two quick saves can't each read
   * the old file and lose the other's change.
   */
  let storageQueue: Promise<unknown> = Promise.resolve();

  function editStorage(change: (storage: Storage) => Storage): Promise<Storage> {
    const run = storageQueue.then(async () => {
      const next = change(await readStorage());
      // Every change must leave a file that loads: the same checks as on reading, so no
      // edit (whatever its own checks missed) can save a slot doubled up or a shelf over-full.
      try {
        parseStorage(serialiseStorage(next));
      } catch (error) {
        if (error instanceof DataFileError) throw new StorageError(error.message.replace(/^data\/storage\.json: /, ''));
        throw error;
      }
      await mkdir(dataDir, { recursive: true });
      // Written beside it then renamed over it, so a crash never leaves half a file.
      const path = join(dataDir, STORAGE_FILE);
      await writeFile(`${path}.tmp`, serialiseStorage(next), 'utf8');
      await rename(`${path}.tmp`, path);
      return next;
    });
    storageQueue = run.catch(() => undefined);
    return run;
  }

  /** A file in the folder, or null when it isn't there. */
  async function readOptional(name: string, dir = dataDir): Promise<string | null> {
    try {
      return await readFile(join(dir, name), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  /** A hand-maintained JSON file: the data folder's copy, else the built-in one. */
  async function readConfig(name: string): Promise<string | null> {
    return (await readOptional(name)) ?? (defaultsDir ? await readOptional(name, defaultsDir) : null);
  }

  /**
   * The Vivino export, less the wishlist entries it mixes in, read on each
   * request: it's small, and replacing it needs no restart.
   */
  async function readVivino() {
    const csv = await readOptional(VIVINO_FILE);
    if (csv === null) return null;
    const wishlist = await readOptional(WISHLIST_FILE);
    return { export: parseVivino(csv, wishlist), hasWishlist: wishlist !== null };
  }

  /** The style-to-grape table, read on each request so edits show without a restart. */
  async function readGrapeStyles(): Promise<Map<string, string>> {
    const json = await readConfig(GRAPE_STYLES_FILE);
    return json === null ? new Map() : parseGrapeStyles(json);
  }

  /** The region-grouping table, read on each request like the grape table. */
  async function readRegions(): Promise<Map<string, string>> {
    const json = await readConfig(REGIONS_FILE);
    return json === null ? new Map() : parseRegions(json);
  }

  /** The options in data/settings.json, read on each request so edits show without a restart. */
  async function readSettings(): Promise<Settings> {
    const json = await readConfig(SETTINGS_FILE);
    return json === null ? DEFAULT_SETTINGS : parseSettings(json);
  }

  /** Every wine drunk or tasted, from both apps, with the check-ins behind each. */
  async function readMerged() {
    const tables = await readTables(CONSUMED_TABLES);
    const [consumed, notes, purchases] = tables;
    const producers = new Map([
      ...(purchases?.csv ? parseProducers(purchases.csv) : []),
      ...(notes?.csv ? parseProducers(notes.csv) : []),
    ]);
    const bottles = fillProducers(consumed?.csv ? parseConsumed(consumed.csv) : [], producers);
    const entries = buildEntries(bottles, notes?.csv ? parseNotes(notes.csv) : []);
    const read = await readVivino();
    const vivino = read?.export ?? null;
    const merged = mergeWines(entries, vivino?.checkIns ?? [], await readGrapeStyles(), await readRegions());
    return { tables, bottles, vivino, hasWishlist: read?.hasWishlist ?? false, merged };
  }

  async function readConsumed(): Promise<ConsumedData> {
    const { tables, bottles, vivino, hasWishlist, merged } = await readMerged();
    const wines = merged.map((m) => m.line);
    return {
      ...freshness(tables),
      wines,
      totals: consumedTotals(wines),
      value: consumedValue(bottles),
      vivinoCheckIns: vivino?.checkIns.length ?? null,
      vivinoUnidentified: vivino?.unidentified ?? 0,
      vivinoWishlisted: vivino && hasWishlist ? vivino.wishlisted : null,
      unmappedStyles: unmappedStyles(wines),
      unmappedRegions: unmappedRegions(wines),
    };
  }

  async function readScores(): Promise<ScoresData> {
    const { tables, vivino, merged } = await readMerged();
    const tastings = buildTastings(merged);
    return {
      ...freshness(tables),
      tastings,
      totals: scoresTotals(tastings),
      vivinoCheckIns: vivino?.checkIns.length ?? null,
      vivinoUnrated: vivino?.checkIns.filter((c) => !c.score && !c.review).length ?? 0,
    };
  }

  /** One table at a time, so a failure doesn't leave a second fetch running. */
  async function syncTables(tables: readonly Table[], force: boolean): Promise<OutcomeBody> {
    const outcomes: SyncOutcome[] = [];
    for (const table of tables) outcomes.push(await syncer({ table, force }));
    return combineOutcomes(outcomes);
  }

  return function api(req: IncomingMessage, res: ServerResponse, next: Next): void {
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (!url.pathname.startsWith('/api/')) return next();

    const force = url.searchParams.get('force') === '1';
    const route = `${req.method} ${url.pathname}`;

    const handle = async () => {
      const ep = /^(PUT|DELETE) \/api\/storage\/bonds\/([\w-]{1,64})\/en-primeur\/(\w{1,32})$/.exec(route);
      if (ep) {
        const [, method, bondId, wineId] = ep as unknown as [string, string, string, string];
        if (method === 'DELETE') {
          return send(res, 200, await editStorage((storage) => clearEnPrimeur(storage, bondId, wineId)));
        }
        const input = await readJson(req);
        return send(res, 200, await editStorage((storage) => setEnPrimeur(storage, bondId, wineId, input)));
      }

      const split = /^POST \/api\/storage\/bonds\/([\w-]{1,64})\/cases\/([\w-]{1,64})\/split$/.exec(route);
      if (split) {
        const [, bondId, caseId] = split as unknown as [string, string, string];
        return send(res, 200, await editStorage((storage) => splitCase(storage, bondId, caseId)));
      }

      const add = /^POST \/api\/storage\/bonds\/([\w-]{1,64})\/add$/.exec(route);
      if (add) {
        const bondId = add[1]!;
        const input = await readJson(req);
        const { wineId, count } = (input ?? {}) as { wineId?: unknown; count?: unknown };
        // Only bottles waiting for a place can go in: the stock says how many there are.
        const stock = (await readCellar()).wines;
        return send(
          res,
          200,
          await editStorage((storage) => {
            const waiting = unassignedBottles(storage, stock).find((u) => u.wineId === wineId)?.count ?? 0;
            if (typeof count === 'number' && count > waiting) {
              throw new StorageError(
                waiting === 0
                  ? "That wine has no bottles waiting for a place: they're all placed already."
                  : `Only ${waiting} ${waiting === 1 ? 'bottle is' : 'bottles are'} waiting for a place.`,
              );
            }
            return addToBond(storage, bondId, input);
          }),
        );
      }

      if (route === 'POST /api/storage/remove') {
        const input = await readJson(req);
        return send(res, 200, await editStorage((storage) => removeBottles(storage, input)));
      }

      if (route === 'POST /api/storage/move') {
        const input = await readJson(req);
        // Placing an unassigned bottle needs the stock, which storage alone doesn't know.
        const from = (input as { from?: { kind?: unknown; wineId?: unknown } } | null)?.from;
        const stock = from?.kind === 'unassigned' ? (await readCellar()).wines : null;
        return send(
          res,
          200,
          await editStorage((storage) => {
            if (stock && !unassignedBottles(storage, stock).some((u) => u.wineId === from?.wineId)) {
              throw new StorageError("That wine has no bottles waiting for a place: they're all placed already.");
            }
            return moveBottle(storage, input);
          }),
        );
      }

      const move = /^POST \/api\/storage\/racks\/([\w-]{1,64})\/move$/.exec(route);
      if (move) {
        const rackId = move[1]!;
        const input = await readJson(req);
        return send(res, 200, await editStorage((storage) => moveInRack(storage, rackId, input)));
      }

      const unit = /^PUT \/api\/storage\/(racks|fridges|bonds)\/([\w-]{1,64})$/.exec(route);
      if (unit) {
        const save = unit[1] === 'racks' ? saveRack : unit[1] === 'fridges' ? saveFridge : saveBond;
        const id = unit[2]!;
        const input = await readJson(req);
        return send(res, 200, await editStorage((storage) => save(storage, id, input)));
      }

      switch (route) {
        case 'GET /api/cellar':
          return send(res, 200, await readCellar());

        case 'POST /api/sync': {
          const outcome = await syncTables(CELLAR_TABLES, force);
          const body: SyncResponse<Cellar> = { ...(await readCellar()), outcome };
          return send(res, 200, body);
        }

        case 'GET /api/consumed':
          return send(res, 200, await readConsumed());

        case 'POST /api/consumed/sync': {
          const outcome = await syncTables(CONSUMED_TABLES, force);
          const body: SyncResponse<ConsumedData> = { ...(await readConsumed()), outcome };
          return send(res, 200, body);
        }

        case 'GET /api/scores':
          return send(res, 200, await readScores());

        case 'POST /api/scores/sync': {
          const outcome = await syncTables(SCORES_TABLES, force);
          const body: SyncResponse<ScoresData> = { ...(await readScores()), outcome };
          return send(res, 200, body);
        }

        case 'GET /api/settings':
          return send(res, 200, await readSettings());

        default:
          return send(res, 404, { error: `No route for ${route}` });
      }
    };

    handle().catch((error: unknown) => {
      // The credentials and CellarTracker's own refusals are the two failures
      // worth showing verbatim: both tell the user exactly what to go and fix.
      // A hand-edited data file that won't parse is the third: its message
      // names the file and what's wrong with it.
      const expected =
        error instanceof StorageError ||
        error instanceof MissingCredentialsError ||
        error instanceof CellarTrackerError ||
        error instanceof DataFileError;
      const status =
        error instanceof MissingCredentialsError || error instanceof StorageError ? 400 : error instanceof DataFileError ? 500 : expected ? 502 : 500;

      if (!expected) console.error(error);

      send(res, status, {
        error: expected && error instanceof Error ? error.message : 'Something went wrong.',
      });
    });
  };
}

/** Enough for any rack's settings; a body bigger than this is a mistake. */
const MAX_BODY = 64 * 1024;

/** A request's JSON body. Bad JSON, or too much of it, is a StorageError (400). */
async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new StorageError('That request is too large.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new StorageError('The request body should be JSON.');
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(json),
    'Cache-Control': 'no-store',
  });
  res.end(json);
}
