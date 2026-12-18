import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import test, { describe } from 'node:test';

import {
  combineOutcomes,
  createApi,
  type Cellar,
  type ConsumedData,
  type ScoresData,
  type SyncResponse,
} from '../src/api.ts';
import { DEFAULT_SETTINGS } from '../src/settings.ts';
import { filePath } from '../src/sync.ts';

const csv =
  'iWine,Wine,Quantity,Pending,Vintage,Producer,Type,Country\n' +
  '1,Château Batailley,6,0,2022,Château Batailley,Red,France\n' +
  '2,Chapel Down,1,0,1001,Chapel Down,White - Sparkling,England\n';

const testCredentials = () => ({ user: 'tom', password: 'secret' });

const newDataDir = () => mkdtemp(join(tmpdir(), 'cellar-api-'));

const stubFetch = (body = csv) =>
  (async () =>
    new Response(Uint8Array.from([...body].map((c) => c.charCodeAt(0) & 0xff)))) as unknown as typeof fetch;

type Result = { status: number; body: any; nexted: boolean };

/** Drives the middleware with a fake request and collects what it answered. */
function call(
  api: ReturnType<typeof createApi>,
  method: string,
  url: string,
  /** A JSON request body, as sent by the page. */
  body?: unknown,
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const res = {
      writeHead(status: number) {
        (this as any).status = status;
        return this;
      },
      end(body: string) {
        try {
          resolve({ status: (this as any).status, body: JSON.parse(body), nexted: false });
        } catch (error) {
          reject(error);
        }
      },
    } as unknown as ServerResponse;

    const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))];
    const req = Object.assign(Readable.from(chunks), { method, url }) as unknown as IncomingMessage;

    api(req, res, (error) => {
      if (error) reject(error);
      else resolve({ status: 0, body: null, nexted: true });
    });
  });
}

describe('GET /api/cellar', () => {
  test('returns the parsed cellar with its totals', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir), csv, 'utf8');

    const { status, body } = await call(createApi({ dataDir }), 'GET', '/api/cellar');
    const cellar = body as Cellar;

    assert.equal(status, 200);
    assert.equal(cellar.wines.length, 2);
    // The fixture has no Valuation column, so nothing is valued.
    assert.deepEqual(cellar.totals, {
      wines: 2,
      bottles: 7,
      pending: 0,
      value: 0,
      unvaluedBottles: 7,
      averageValue: null,
    });
    assert.equal(cellar.wines[0]!.wine, 'Château Batailley');
    assert.ok(cellar.lastSyncedAt, 'should report when it was synced');
  });

  test('is empty rather than broken before the first sync', async () => {
    const dataDir = await newDataDir();

    const { status, body } = await call(createApi({ dataDir }), 'GET', '/api/cellar');

    assert.equal(status, 200);
    assert.deepEqual((body as Cellar).wines, []);
    assert.equal((body as Cellar).lastSyncedAt, null);
  });

  test('applies the NV rule on the way out', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir), csv, 'utf8');

    const { body } = await call(createApi({ dataDir }), 'GET', '/api/cellar');
    const nv = (body as Cellar).wines.find((w) => w.wine === 'Chapel Down')!;

    assert.equal(nv.isNonVintage, true);
    assert.equal(nv.vintage, null);
  });
});

describe('POST /api/sync', () => {
  test('pulls from CellarTracker and returns the fresh cellar', async () => {
    const dataDir = await newDataDir();
    const api = createApi({ dataDir, fetchImpl: stubFetch(), credentials: testCredentials });

    const { status, body } = await call(api, 'POST', '/api/sync');
    const response = body as SyncResponse;

    assert.equal(status, 200);
    assert.deepEqual(response.outcome, { status: 'synced', records: 2 });
    assert.equal(response.wines.length, 2);
  });

  test('reports a skip rather than hammering CellarTracker', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir), csv, 'utf8');
    let calls = 0;
    const counting = (async () => {
      calls++;
      return new Response('');
    }) as unknown as typeof fetch;

    const { body } = await call(createApi({ dataDir, fetchImpl: counting, credentials: testCredentials }), 'POST', '/api/sync');

    assert.equal((body as SyncResponse).outcome.status, 'skipped');
    assert.equal(calls, 0);
  });

  test('force=1 overrides the freshness check', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir), 'stale', 'utf8');
    const api = createApi({ dataDir, fetchImpl: stubFetch(), credentials: testCredentials });

    const { body } = await call(api, 'POST', '/api/sync?force=1');

    assert.equal((body as SyncResponse).outcome.status, 'synced');
  });

  test('explains a CellarTracker refusal without leaking the password', async () => {
    const dataDir = await newDataDir();
    const refusing = (async () =>
      new Response('You are currently not logged into CellarTracker.')) as unknown as typeof fetch;

    const { status, body } = await call(
      createApi({ dataDir, fetchImpl: refusing, credentials: testCredentials }),
      'POST',
      '/api/sync',
    );

    assert.equal(status, 502);
    assert.match(body.error, /not logged into CellarTracker/);
    assert.ok(!body.error.includes('secret'), 'the password must not appear');
  });
});

const consumedCsv =
  'iConsumed,iWine,ConsumedYear,ConsumedMonth,ConsumedDay,ShortType,iNote,Vintage,Wine\n' +
  '1,100,2026,11,15,Drank,500,2016,Château Larrivet-Haut-Brion\n' +
  '2,200,2026,9,26,Drank,0,2022,Château de Beaucastel Châteauneuf-du-Pape\n';

const notesCsv =
  'iNote,iWine,TastingDate,Rating,TastingNotes,Vintage,Wine,Producer\n' +
  '500,100,15/11/2026,82,Thin.,2016,Château Larrivet-Haut-Brion,Château Larrivet-Haut-Brion\n' +
  '501,200,27/09/2026,93,Written up the next morning.,2022,Château de Beaucastel Châteauneuf-du-Pape,Château de Beaucastel\n' +
  '502,300,07/11/2026,85,A tasting.,2019,Psi Ribera del Duero,Psi\n';

const purchasesCsv =
  'iWine,Producer,Wine\n' +
  '100,Château Larrivet-Haut-Brion,Château Larrivet-Haut-Brion\n' +
  '200,Château de Beaucastel,Château de Beaucastel Châteauneuf-du-Pape\n';

const vivinoCsv =
  'Winery,Wine name,Vintage,Region,Country,Your rating,Scan date,Wine type,Regional wine style\n' +
  'Château de Beaucastel,Châteauneuf-du-Pape,2022,Châteauneuf-du-Pape,France,4.5,,Red Wine,Southern Rhône Red\n' +
  'Dominus,Othello,2019,Napa Valley,United States,4.3,,Red Wine,Napa Valley Bordeaux Blend\n' +
  'Dominus,Othello,2019,Napa Valley,United States,4.1,,Red Wine,Napa Valley Bordeaux Blend\n';

/** Answers each CellarTracker table with its own CSV, latin-1 encoded like the real thing. */
function tableFetch(tables: Record<string, string>, asked: string[] = []) {
  return (async (url: URL) => {
    const table = new URL(url).searchParams.get('Table')!;
    asked.push(table);
    const body = tables[table] ?? '';
    return new Response(Uint8Array.from([...body].map((c) => c.charCodeAt(0) & 0xff)));
  }) as unknown as typeof fetch;
}

describe('GET /api/consumed', () => {
  test('lists each wine once, counting its check-ins', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir, 'Consumed'), consumedCsv, 'utf8');
    await writeFile(filePath(dataDir, 'Notes'), notesCsv, 'utf8');

    const { status, body } = await call(createApi({ dataDir }), 'GET', '/api/consumed');
    const page = body as ConsumedData;

    assert.equal(status, 200);
    // Two bottles with their notes, and one note with no bottle.
    assert.deepEqual(
      page.wines.map((w) => [w.wine, w.bottles]).sort(),
      [
        ['Château Larrivet-Haut-Brion', 1],
        ['Château de Beaucastel Châteauneuf-du-Pape', 1],
        ['Psi Ribera del Duero', 1],
      ],
    );
    assert.equal(page.vivinoCheckIns, null, 'no Vivino export saved');
    assert.equal(
      page.wines.find((w) => w.wine === 'Château Larrivet-Haut-Brion')!.producer,
      'Château Larrivet-Haut-Brion',
      'from the note, as Consumed has no Producer column',
    );
    assert.ok(page.syncedAt.Consumed && page.syncedAt.Notes);
  });

  test('merges the Vivino export in', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir, 'Consumed'), consumedCsv, 'utf8');
    await writeFile(filePath(dataDir, 'Notes'), notesCsv, 'utf8');
    await writeFile(join(dataDir, 'vivino.csv'), vivinoCsv, 'utf8');

    const { body } = await call(createApi({ dataDir }), 'GET', '/api/consumed');
    const page = body as ConsumedData;
    const beaucastel = page.wines.find((w) => w.wine === 'Château de Beaucastel Châteauneuf-du-Pape')!;
    const othello = page.wines.find((w) => w.wine === 'Dominus Othello')!;

    assert.equal(page.vivinoCheckIns, 3);
    assert.equal(page.vivinoUnidentified, 0);
    assert.deepEqual(beaucastel.counts, { CellarTracker: 1, Vivino: 1 });
    assert.equal(beaucastel.bottles, 1, 'one bottle, logged in both apps');
    assert.equal(othello.bottles, 2, 'two check-ins in Vivino');
    assert.equal(page.totals.inBoth, 1);
  });

  test('leaves out wishlist entries listed in data/wishlisted.csv', async () => {
    const dataDir = await newDataDir();
    const unrated = 'Two Hands,Holy Grail Shiraz,2019,Barossa Valley,Australia,,,Red Wine,Australian Shiraz\n';
    await writeFile(join(dataDir, 'vivino.csv'), vivinoCsv + unrated, 'utf8');
    const api = createApi({ dataDir });

    const before = (await call(api, 'GET', '/api/consumed')).body as ConsumedData;
    await writeFile(
      join(dataDir, 'wishlisted.csv'),
      'Winery,Wine name,Vintage,Wishlisted date\nTwo Hands,Holy Grail Shiraz,2019,2025-11-28 18:40:54\n',
      'utf8',
    );
    const after = (await call(api, 'GET', '/api/consumed')).body as ConsumedData;

    assert.equal(before.vivinoWishlisted, null, 'no wishlist to check against');
    assert.ok(before.wines.some((w) => w.producer === 'Two Hands'));
    assert.equal(after.vivinoWishlisted, 1);
    assert.equal(after.vivinoCheckIns, 3);
    assert.ok(!after.wines.some((w) => w.producer === 'Two Hands'));
  });

  test('takes producers from the Purchase table, which Consumed lacks', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir, 'Consumed'), consumedCsv, 'utf8');
    await writeFile(filePath(dataDir, 'Purchase'), purchasesCsv, 'utf8');

    const { body } = await call(createApi({ dataDir }), 'GET', '/api/consumed');
    const larrivet = (body as ConsumedData).wines.find((w) => w.wine === 'Château Larrivet-Haut-Brion')!;

    assert.equal(larrivet.producer, 'Château Larrivet-Haut-Brion');
  });

  test('maps Vivino styles to grapes from data/grape-styles.json', async () => {
    const dataDir = await newDataDir();
    await writeFile(join(dataDir, 'vivino.csv'), vivinoCsv, 'utf8');
    await writeFile(join(dataDir, 'grape-styles.json'), '{ "Napa Valley Bordeaux Blend": "Red Bordeaux Blend" }', 'utf8');

    const { body } = await call(createApi({ dataDir }), 'GET', '/api/consumed');
    const page = body as ConsumedData;

    assert.equal(page.wines.find((w) => w.wine === 'Dominus Othello')!.grape, 'Red Bordeaux Blend');
    assert.deepEqual(page.unmappedStyles, ['Southern Rhône Red']);
  });

  test('says what is wrong with a broken grape-styles.json', async () => {
    const dataDir = await newDataDir();
    await writeFile(join(dataDir, 'grape-styles.json'), '{ "French Champagne": }', 'utf8');

    const { status, body } = await call(createApi({ dataDir }), 'GET', '/api/consumed');

    assert.equal(status, 500);
    assert.match(body.error, /grape-styles\.json is not valid JSON/);
  });

  test('is empty rather than broken before the first sync', async () => {
    const dataDir = await newDataDir();

    const { body } = await call(createApi({ dataDir }), 'GET', '/api/consumed');

    assert.deepEqual((body as ConsumedData).wines, []);
    assert.equal((body as ConsumedData).lastSyncedAt, null);
  });
});

describe('GET /api/cellar regions', () => {
  test('groups each wine through data/regions.json, as the consumed page does', async () => {
    const dataDir = await newDataDir();
    await writeFile(
      filePath(dataDir, 'List'),
      'iWine,Wine,Quantity,Vintage,Region,SubRegion,Appellation\n' +
        '1,Vieux Télégraphe,6,2010,Rhône,Southern Rhône,Châteauneuf-du-Pape\n' +
        '2,Penfolds Bin 389,1,2021,South Australia,,\n',
      'utf8',
    );
    await writeFile(join(dataDir, 'regions.json'), '{ "Southern Rhône": "Southern Rhône" }', 'utf8');
    const { body } = await call(createApi({ dataDir }), 'GET', '/api/cellar');
    const groups = (body as Cellar).wines.map((w) => [w.regionGroup, w.regionMapped]);

    assert.deepEqual(groups, [
      ['Southern Rhône', true],
      ['South Australia', false],
    ]);
  });
});

describe('GET /api/scores', () => {
  test('lists every tasting from both apps, one line each', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir, 'Consumed'), consumedCsv, 'utf8');
    await writeFile(filePath(dataDir, 'Notes'), notesCsv, 'utf8');
    await writeFile(join(dataDir, 'vivino.csv'), vivinoCsv, 'utf8');

    const { status, body } = await call(createApi({ dataDir }), 'GET', '/api/scores');
    const page = body as ScoresData;

    assert.equal(status, 200);
    // Three CellarTracker notes, three rated Vivino check-ins.
    assert.deepEqual(
      page.tastings.map((t) => [t.wine, t.source, t.score?.value]).sort(),
      [
        ['Château Larrivet-Haut-Brion', 'CellarTracker', 82],
        ['Château de Beaucastel Châteauneuf-du-Pape', 'CellarTracker', 93],
        ['Château de Beaucastel Châteauneuf-du-Pape', 'Vivino', 95],
        ['Dominus Othello', 'Vivino', 91],
        ['Dominus Othello', 'Vivino', 93],
        ['Psi Ribera del Duero', 'CellarTracker', 85],
      ],
    );
    assert.equal(page.totals.wines, 4);
    assert.equal(page.totals.tastedMoreThanOnce, 2);
    assert.equal(page.vivinoUnrated, 0);
    assert.ok(page.syncedAt.Notes);
  });

  test('is empty rather than broken before the first sync', async () => {
    const { body } = await call(createApi({ dataDir: await newDataDir() }), 'GET', '/api/scores');
    assert.deepEqual((body as ScoresData).tastings, []);
    assert.equal((body as ScoresData).vivinoCheckIns, null);
  });
});

describe('POST /api/scores/sync', () => {
  test('pulls the same tables as the consumed page', async () => {
    const asked: string[] = [];
    const api = createApi({
      dataDir: await newDataDir(),
      credentials: testCredentials,
      fetchImpl: tableFetch({ Consumed: consumedCsv, Notes: notesCsv, Purchase: purchasesCsv }, asked),
    });

    const { status, body } = await call(api, 'POST', '/api/scores/sync');
    const page = body as SyncResponse<ScoresData>;

    assert.equal(status, 200);
    assert.deepEqual(asked, ['Consumed', 'Notes', 'Purchase']);
    assert.equal(page.outcome.status, 'synced');
    assert.equal(page.tastings.length, 3);
  });
});

describe('POST /api/consumed/sync', () => {
  test('pulls Consumed, Notes and Purchase, and returns the page', async () => {
    const dataDir = await newDataDir();
    const asked: string[] = [];
    const api = createApi({
      dataDir,
      fetchImpl: tableFetch({ Consumed: consumedCsv, Notes: notesCsv, Purchase: purchasesCsv }, asked),
      credentials: testCredentials,
    });

    const { status, body } = await call(api, 'POST', '/api/consumed/sync');
    const response = body as SyncResponse<ConsumedData>;

    assert.equal(status, 200);
    assert.deepEqual(asked, ['Consumed', 'Notes', 'Purchase']);
    assert.deepEqual(response.outcome, { status: 'synced', records: 7 });
    assert.equal(response.totals.wines, 3);
    assert.ok(response.wines.every((w) => w.producer), 'every wine has a producer');
  });

  test('still fetches a table that is stale when the others are fresh', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir, 'Notes'), notesCsv, 'utf8');
    await writeFile(filePath(dataDir, 'Purchase'), purchasesCsv, 'utf8');
    const asked: string[] = [];
    const api = createApi({
      dataDir,
      fetchImpl: tableFetch({ Consumed: consumedCsv }, asked),
      credentials: testCredentials,
    });

    const { body } = await call(api, 'POST', '/api/consumed/sync');

    assert.deepEqual(asked, ['Consumed']);
    assert.deepEqual((body as SyncResponse<ConsumedData>).outcome, { status: 'synced', records: 2 });
  });

  test('picks up a replaced Vivino export, even when CellarTracker is skipped', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir, 'Consumed'), consumedCsv, 'utf8');
    await writeFile(filePath(dataDir, 'Notes'), notesCsv, 'utf8');
    await writeFile(filePath(dataDir, 'Purchase'), purchasesCsv, 'utf8');
    const api = createApi({ dataDir, fetchImpl: tableFetch({}), credentials: testCredentials });

    const before = (await call(api, 'POST', '/api/consumed/sync')).body as SyncResponse<ConsumedData>;
    await writeFile(join(dataDir, 'vivino.csv'), vivinoCsv, 'utf8');
    const after = (await call(api, 'POST', '/api/consumed/sync')).body as SyncResponse<ConsumedData>;

    assert.equal(after.outcome.status, 'skipped', 'CellarTracker was synced moments ago');
    assert.equal(before.vivinoCheckIns, null);
    assert.equal(after.vivinoCheckIns, 3, 'the new file was read');
  });

  test('does not touch the cellar', async () => {
    const dataDir = await newDataDir();
    const asked: string[] = [];
    const api = createApi({
      dataDir,
      fetchImpl: tableFetch({ Consumed: consumedCsv, Notes: notesCsv }, asked),
      credentials: testCredentials,
    });

    await call(api, 'POST', '/api/consumed/sync');

    assert.ok(!asked.includes('List'));
  });
});

describe('GET /api/settings', () => {
  test('returns the defaults when there is no settings file', async () => {
    const { status, body } = await call(createApi({ dataDir: await newDataDir() }), 'GET', '/api/settings');
    assert.equal(status, 200);
    assert.deepEqual(body, DEFAULT_SETTINGS);
  });

  test('reads data/settings.json afresh on each request', async () => {
    const dataDir = await newDataDir();
    const api = createApi({ dataDir });
    await writeFile(join(dataDir, 'settings.json'), '{ "ratings": { "minWines": 4 } }', 'utf8');
    assert.equal((await call(api, 'GET', '/api/settings')).body.ratings.minWines, 4);

    await writeFile(join(dataDir, 'settings.json'), '{ "ratings": { "minWines": 12 } }', 'utf8');
    assert.equal((await call(api, 'GET', '/api/settings')).body.ratings.minWines, 12);
  });

  test('falls back to the built-in copy when the data folder has none', async () => {
    const defaultsDir = await newDataDir();
    await writeFile(join(defaultsDir, 'settings.json'), '{ "ratings": { "minWines": 7 } }', 'utf8');
    const api = createApi({ dataDir: await newDataDir(), defaultsDir });
    assert.equal((await call(api, 'GET', '/api/settings')).body.ratings.minWines, 7);
  });

  test("prefers the data folder's copy over the built-in one", async () => {
    const [dataDir, defaultsDir] = await Promise.all([newDataDir(), newDataDir()]);
    await writeFile(join(defaultsDir, 'settings.json'), '{ "ratings": { "minWines": 7 } }', 'utf8');
    await writeFile(join(dataDir, 'settings.json'), '{ "ratings": { "minWines": 3 } }', 'utf8');
    const api = createApi({ dataDir, defaultsDir });
    assert.equal((await call(api, 'GET', '/api/settings')).body.ratings.minWines, 3);
  });

  test('says what is wrong with a broken settings.json', async () => {
    const dataDir = await newDataDir();
    await writeFile(join(dataDir, 'settings.json'), '{ "ratings": { "minWines": 0 } }', 'utf8');
    const { status, body } = await call(createApi({ dataDir }), 'GET', '/api/settings');
    assert.equal(status, 500);
    assert.match(body.error, /ratings\.minWines should be a whole number/);
  });
});

describe('combineOutcomes', () => {
  const at = new Date();

  test('is synced if any table was, counting the rows fetched', () => {
    assert.deepEqual(
      combineOutcomes([
        { status: 'synced', records: 60, syncedAt: at },
        { status: 'skipped', ageMs: 1000, syncedAt: at },
      ]),
      { status: 'synced', records: 60 },
    );
  });

  test('when all were skipped, waits for the freshest table', () => {
    assert.deepEqual(
      combineOutcomes([
        { status: 'skipped', ageMs: 50_000, syncedAt: at },
        { status: 'skipped', ageMs: 10_000, syncedAt: at },
      ]),
      { status: 'skipped', ageMs: 10_000 },
    );
  });
});

describe('routing', () => {
  test('passes anything outside /api to the next handler', async () => {
    const dataDir = await newDataDir();
    const { nexted } = await call(createApi({ dataDir }), 'GET', '/index.html');
    assert.equal(nexted, true);
  });

  test('404s an unknown api route', async () => {
    const dataDir = await newDataDir();
    const { status } = await call(createApi({ dataDir }), 'GET', '/api/nope');
    assert.equal(status, 404);
  });
});

describe('PUT /api/storage/racks/:id', () => {
  const rack = { name: 'Wine rack', columns: 10, rows: 15, columnLabels: ['Australia', 'France 1'] };

  test('saves a new rack to data/storage.json and returns the storage', async () => {
    const dataDir = await newDataDir();
    const { status, body } = await call(createApi({ dataDir }), 'PUT', '/api/storage/racks/rack-a', rack);
    assert.equal(status, 200);
    assert.deepEqual(body, { racks: [{ id: 'rack-a', ...rack }], placements: [], fridges: [], fridgePlacements: [], bonds: [], bondPlacements: [], enPrimeur: [] });

    const saved = JSON.parse(await readFile(join(dataDir, 'storage.json'), 'utf8'));
    assert.equal(saved.racks[0].name, 'Wine rack');
  });

  test('the cellar carries the storage and flags bottles placed but no longer in stock', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir), csv, 'utf8');
    await writeFile(
      join(dataDir, 'storage.json'),
      JSON.stringify({
        racks: [{ id: 'rack-a', ...rack }],
        // Chapel Down (iWine 2) has 1 in stock, but 2 are placed.
        placements: [
          { wineId: '2', rack: 'rack-a', column: 1, position: 1 },
          { wineId: '2', rack: 'rack-a', column: 1, position: 2 },
        ],
      }),
      'utf8',
    );
    const { body } = await call(createApi({ dataDir }), 'GET', '/api/cellar');
    assert.equal((body as Cellar).storage.placements.length, 2);
    assert.deepEqual((body as Cellar).storageProblems, [{ wineId: '2', placed: 2, held: 1, drunk: null }]);
  });

  test('says what is wrong with a bad rack, and saves nothing', async () => {
    const dataDir = await newDataDir();
    const api = createApi({ dataDir });
    const { status, body } = await call(api, 'PUT', '/api/storage/racks/rack-a', { ...rack, rows: 0 });
    assert.equal(status, 400);
    assert.match(body.error, /rows should be a whole number/);
    assert.deepEqual((await call(api, 'GET', '/api/cellar')).body.storage, { racks: [], placements: [], fridges: [], fridgePlacements: [], bonds: [], bondPlacements: [], enPrimeur: [] });
  });

  test('keeps both of two saves sent at once', async () => {
    const dataDir = await newDataDir();
    const api = createApi({ dataDir });
    await Promise.all([
      call(api, 'PUT', '/api/storage/racks/rack-a', rack),
      call(api, 'PUT', '/api/storage/racks/rack-b', { ...rack, name: 'Garage' }),
    ]);
    const { body } = await call(api, 'GET', '/api/cellar');
    assert.deepEqual(body.storage.racks.map((r: { id: string }) => r.id).sort(), ['rack-a', 'rack-b']);
  });
});

describe('PUT /api/storage/fridges/:id', () => {
  const fridge = {
    name: 'Left fridge',
    shelves: [
      { label: 'Top', capacity: 7, zone: 'Upper' },
      { label: '', capacity: 9, zone: 'Lower' },
    ],
    zones: [
      { name: 'Upper', temperature: 16 },
      { name: 'Lower', temperature: 12 },
    ],
    humidity: null,
  };

  test('saves a fridge beside the racks', async () => {
    const dataDir = await newDataDir();
    const api = createApi({ dataDir });
    await call(api, 'PUT', '/api/storage/racks/rack-a', { name: 'Wine rack', columns: 2, rows: 2, columnLabels: [] });
    const { status, body } = await call(api, 'PUT', '/api/storage/fridges/fridge-l', fridge);
    assert.equal(status, 200);
    assert.equal(body.racks.length, 1);
    assert.deepEqual(body.fridges, [{ id: 'fridge-l', ...fridge }]);
  });

  test('says what is wrong with a bad fridge', async () => {
    const { status, body } = await call(createApi({ dataDir: await newDataDir() }), 'PUT', '/api/storage/fridges/f', {
      ...fridge,
      shelves: [],
    });
    assert.equal(status, 400);
    assert.match(body.error, /shelves should be a list of 1 to/);
  });
});

describe('POST /api/storage/racks/:id/move', () => {
  test('swaps two bottles and saves the result', async () => {
    const dataDir = await newDataDir();
    await writeFile(
      join(dataDir, 'storage.json'),
      JSON.stringify({
        racks: [{ id: 'rack-a', name: 'Wine rack', columns: 2, rows: 2, columnLabels: [] }],
        placements: [
          { wineId: '1', rack: 'rack-a', column: 1, position: 1 },
          { wineId: '2', rack: 'rack-a', column: 2, position: 2 },
        ],
      }),
      'utf8',
    );
    const api = createApi({ dataDir });
    const { status, body } = await call(api, 'POST', '/api/storage/racks/rack-a/move', {
      from: { column: 1, position: 1 },
      to: { column: 2, position: 2 },
    });
    assert.equal(status, 200);
    assert.deepEqual(
      body.placements.map((p: { wineId: string; column: number }) => [p.wineId, p.column]).sort(),
      [
        ['1', 2],
        ['2', 1],
      ],
    );
    const saved = JSON.parse(await readFile(join(dataDir, 'storage.json'), 'utf8'));
    assert.equal(saved.placements.find((p: { wineId: string }) => p.wineId === '1').column, 2);
  });
});

describe('en primeur endpoints', () => {
  test('mark, date and then arrive a wine in bond', async () => {
    const dataDir = await newDataDir();
    await writeFile(
      join(dataDir, 'storage.json'),
      JSON.stringify({ bonds: [{ id: 'bond-lw', name: 'L&W' }], bondPlacements: [{ wineId: '1', bond: 'bond-lw' }] }),
      'utf8',
    );
    const api = createApi({ dataDir });
    const marked = await call(api, 'PUT', '/api/storage/bonds/bond-lw/en-primeur/1', { expected: 'Spring 2027' });
    assert.equal(marked.status, 200);
    assert.deepEqual(marked.body.enPrimeur, [{ bond: 'bond-lw', wineId: '1', expected: 'Spring 2027' }]);

    const arrived = await call(api, 'DELETE', '/api/storage/bonds/bond-lw/en-primeur/1');
    assert.deepEqual(arrived.body.enPrimeur, []);
    assert.equal(arrived.body.bondPlacements.length, 1);
  });
});

describe('drunk bottles still placed', () => {
  test('the cellar says when a placed wine was drunk, and remove clears its slot', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir), csv, 'utf8');
    await writeFile(filePath(dataDir, 'Consumed'), consumedCsv, 'utf8');
    await writeFile(
      join(dataDir, 'storage.json'),
      JSON.stringify({
        racks: [{ id: 'rack-a', name: 'Wine rack', columns: 2, rows: 2 }],
        // Larrivet (iWine 100) isn't in the cellar any more: it was drunk on 15 November.
        placements: [{ wineId: '100', rack: 'rack-a', column: 1, position: 1 }],
      }),
      'utf8',
    );
    const api = createApi({ dataDir });
    const { body } = await call(api, 'GET', '/api/cellar');
    assert.deepEqual((body as Cellar).storageProblems, [
      {
        wineId: '100',
        placed: 1,
        held: 0,
        drunk: { count: 1, lastDate: '2026-11-15', name: 'Château Larrivet-Haut-Brion 2016', style: '' },
      },
    ]);

    const removed = await call(api, 'POST', '/api/storage/remove', {
      places: [{ kind: 'rack', rack: 'rack-a', column: 1, position: 1 }],
    });
    assert.equal(removed.status, 200);
    assert.deepEqual(removed.body.placements, []);
  });
});

describe('placing an unassigned bottle', () => {
  test('places one that is waiting, and refuses a wine with none waiting', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir), csv, 'utf8'); // Batailley (1) x6 and Chapel Down (2) x1, none placed
    await writeFile(
      join(dataDir, 'storage.json'),
      JSON.stringify({ racks: [{ id: 'rack-a', name: 'Wine rack', columns: 2, rows: 2 }] }),
      'utf8',
    );
    const api = createApi({ dataDir });
    const slot = (column: number) => ({ kind: 'rack', rack: 'rack-a', column, position: 1 });
    const placed = await call(api, 'POST', '/api/storage/move', { from: { kind: 'unassigned', wineId: '2' }, to: slot(1) });
    assert.equal(placed.status, 200);
    assert.deepEqual(placed.body.placements, [{ wineId: '2', rack: 'rack-a', column: 1, position: 1 }]);

    const again = await call(api, 'POST', '/api/storage/move', { from: { kind: 'unassigned', wineId: '2' }, to: slot(2) });
    assert.equal(again.status, 400);
    assert.match(again.body.error, /no bottles waiting for a place/);
  });
});

describe('POST /api/storage/bonds/:id/add', () => {
  test('puts waiting bottles in bond as a case, and refuses more than are waiting', async () => {
    const dataDir = await newDataDir();
    await writeFile(filePath(dataDir), csv, 'utf8'); // Batailley (1) x6 and Chapel Down (2) x1, none placed
    await writeFile(join(dataDir, 'storage.json'), JSON.stringify({ bonds: [{ id: 'bond-lw', name: 'L&W' }] }), 'utf8');
    const api = createApi({ dataDir });

    const tooMany = await call(api, 'POST', '/api/storage/bonds/bond-lw/add', { wineId: '2', count: 3 });
    assert.equal(tooMany.status, 400);
    assert.match(tooMany.body.error, /Only 1 bottle is waiting/);

    const added = await call(api, 'POST', '/api/storage/bonds/bond-lw/add', {
      wineId: '1',
      count: 6,
      asCase: true,
      enPrimeur: true,
      expected: null,
    });
    assert.equal(added.status, 200);
    assert.equal(added.body.bondPlacements.length, 6);
    assert.ok(added.body.bondPlacements.every((p: { case?: string }) => p.case === 'case-1'));
    assert.deepEqual(added.body.enPrimeur, [{ bond: 'bond-lw', wineId: '1', expected: null }]);

    const again = await call(api, 'POST', '/api/storage/bonds/bond-lw/add', { wineId: '1', count: 1 });
    assert.match(again.body.error, /no bottles waiting/);
  });
});

describe('POST /api/storage/bonds/:id/cases/:caseId/split', () => {
  test('splits a case into bottles', async () => {
    const dataDir = await newDataDir();
    await writeFile(
      join(dataDir, 'storage.json'),
      JSON.stringify({
        bonds: [{ id: 'bond-bbr', name: 'BBR' }],
        bondPlacements: Array.from({ length: 6 }, () => ({ wineId: '1', bond: 'bond-bbr', case: 'vt2010' })),
      }),
      'utf8',
    );
    const { status, body } = await call(createApi({ dataDir }), 'POST', '/api/storage/bonds/bond-bbr/cases/vt2010/split');
    assert.equal(status, 200);
    assert.ok(body.bondPlacements.every((p: { case?: string }) => p.case === undefined));
  });
});
