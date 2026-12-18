/**
 * Where the bottles physically are. CellarTracker doesn't know, so the app
 * keeps it in data/storage.json (git-ignored, written by the API).
 *
 * Three kinds of storage, one bottle per placement in each:
 *
 * - A rack is a grid of columns (stacks) by positions, and a bottle has an
 *   exact slot. Position 1 is the bottom of a column, as a rack fills from the
 *   floor up. A column may have a label ("France 1"); otherwise it's numbered.
 * - A fridge is a set of shelves, numbered from the top as fridges usually
 *   are. A shelf is a bin: it holds up to its capacity, in no particular
 *   order, as bottle shape decides how many fit. Shelves can belong to a
 *   temperature zone, and a fridge may record its humidity.
 * - A bond account (L&W, BBR, The Wine Society) holds wine under bond. It has
 *   no shelves or slots and no capacity: a bottle is simply in it. A wine in
 *   an account can be marked en primeur (bought, not yet shipped), with an
 *   expected release if known; marking it arrived just removes the mark.
 *
 * Racks, fridges and bond accounts share one set of ids, so a placement can't
 * be ambiguous.
 */
import { DataFileError } from './dataFile.ts';

export const STORAGE_FILE = 'storage.json';

/** Generous, but enough to stop a typo drawing a 10,000-slot grid. */
export const MAX_COLUMNS = 40;
export const MAX_ROWS = 40;
export const MAX_SHELVES = 20;
export const MAX_SHELF_CAPACITY = 60;
export const MAX_ZONES = 4;
/** Wine fridges run from about 5°C to 22°C; this leaves room either side. */
export const MIN_TEMPERATURE = -5;
export const MAX_TEMPERATURE = 30;

export type Rack = {
  /** Stable, used by placements: "rack-a". Never shown. */
  id: string;
  /** What the user calls it: "Wine rack". */
  name: string;
  columns: number;
  /** Positions per column. */
  rows: number;
  /** Per column, from column 1; "" or missing means just the number. */
  columnLabels: string[];
  /** Draw labels that start with a country ("France 2") as its flag. Missing means off. */
  flagLabels?: boolean;
};

/** One bottle in one rack slot. */
export type Placement = {
  /** iWine. */
  wineId: string;
  rack: string;
  /** 1-based. */
  column: number;
  /** 1-based, from the bottom. */
  position: number;
};

/** A temperature zone: "Upper" at 12°C. */
export type Zone = {
  name: string;
  /** °C; null when not recorded. */
  temperature: number | null;
};

export type Shelf = {
  /** Optional: "Showpieces". Otherwise it's "Shelf 2". */
  label: string;
  /** Bottles it holds as packed, not as rated. */
  capacity: number;
  /** The zone's name, or null for a fridge without zones. */
  zone: string | null;
};

export type Fridge = {
  id: string;
  name: string;
  /** From the top. */
  shelves: Shelf[];
  zones: Zone[];
  /** Relative humidity, %; null when the fridge doesn't show it. */
  humidity: number | null;
};

/** One bottle on one fridge shelf. */
export type FridgePlacement = {
  wineId: string;
  fridge: string;
  /** 1-based, from the top. */
  shelf: number;
};

/** A merchant's bond account: "L&W". */
export type Bond = {
  id: string;
  name: string;
};

/** One bottle held in a bond account. */
export type BondPlacement = {
  wineId: string;
  bond: string;
  /**
   * The case it's in, when it's still in one: the bottles of a case share
   * this id. Wine is held in bond by the case; splitting one leaves its
   * bottles in the account without it.
   */
  case?: string;
};

/** A wine bought en primeur into a bond account, still to ship. */
export type EnPrimeur = {
  bond: string;
  wineId: string;
  /** When it's expected, as the merchant puts it: "Spring 2027". Null if not known. */
  expected: string | null;
};

export const MAX_EXPECTED_LENGTH = 40;

/** The sizes a case in bond comes in, in bottles. */
export const CASE_SIZES: readonly number[] = [3, 6, 12];

export type Storage = {
  racks: Rack[];
  placements: Placement[];
  fridges: Fridge[];
  fridgePlacements: FridgePlacement[];
  bonds: Bond[];
  bondPlacements: BondPlacement[];
  enPrimeur: EnPrimeur[];
};

export const EMPTY_STORAGE: Storage = {
  racks: [],
  placements: [],
  fridges: [],
  fridgePlacements: [],
  bonds: [],
  bondPlacements: [],
  enPrimeur: [],
};

/** A request to change storage that can't be applied; the message says why. */
export class StorageError extends Error {}

type Fail = (message: string) => never;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

const isNumber = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

function checkId(id: unknown, where: string, fail: Fail): string {
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) fail(`${where} needs an id of letters, digits and dashes.`);
  return id;
}

function checkName(name: unknown, where: string, fail: Fail): string {
  if (typeof name !== 'string' || name.trim() === '') fail(`${where} needs a name.`);
  return name.trim();
}

/** Checks a rack's own fields, naming it in any error. */
function checkRack(rack: unknown, where: string, fail: Fail): Rack {
  if (!isObject(rack)) fail(`${where} should be an object.`);
  const { id, name, columns, rows, columnLabels = [], flagLabels = false } = rack;
  const checkedId = checkId(id, where, fail);
  const checkedName = checkName(name, where, fail);
  if (!isWhole(columns, 1, MAX_COLUMNS)) fail(`${where}: columns should be a whole number from 1 to ${MAX_COLUMNS}.`);
  if (!isWhole(rows, 1, MAX_ROWS)) fail(`${where}: rows should be a whole number from 1 to ${MAX_ROWS}.`);
  if (!Array.isArray(columnLabels) || columnLabels.some((l) => typeof l !== 'string')) {
    fail(`${where}: columnLabels should be a list of names, one per column.`);
  }
  if (columnLabels.length > columns) {
    fail(`${where} has ${columnLabels.length} column labels but only ${columns} columns.`);
  }
  if (typeof flagLabels !== 'boolean') fail(`${where}: flagLabels should be true or false.`);
  return {
    id: checkedId,
    name: checkedName,
    columns,
    rows,
    columnLabels: (columnLabels as string[]).map((l) => l.trim()),
    // Only written when on, so racks saved before flags existed read the same.
    ...(flagLabels ? { flagLabels: true } : {}),
  };
}

/** Checks a fridge's own fields: its shelves, zones and humidity. */
function checkFridge(fridge: unknown, where: string, fail: Fail): Fridge {
  if (!isObject(fridge)) fail(`${where} should be an object.`);
  const { id, name, shelves, zones = [], humidity = null } = fridge;
  const checkedId = checkId(id, where, fail);
  const checkedName = checkName(name, where, fail);

  if (!Array.isArray(zones) || zones.length > MAX_ZONES) fail(`${where}: zones should be a list of up to ${MAX_ZONES}.`);
  const checkedZones = zones.map((zone, i): Zone => {
    const at = `${where}, zone ${i + 1}`;
    if (!isObject(zone)) fail(`${at} should be an object with a name and a temperature.`);
    const zoneName = checkName(zone['name'], at, fail);
    const temperature = zone['temperature'] ?? null;
    if (temperature !== null && !isNumber(temperature, MIN_TEMPERATURE, MAX_TEMPERATURE)) {
      fail(`${at}: temperature should be in °C, from ${MIN_TEMPERATURE} to ${MAX_TEMPERATURE}, or left blank.`);
    }
    return { name: zoneName, temperature: temperature === null ? null : Math.round(temperature * 10) / 10 };
  });
  const zoneNames = new Set(checkedZones.map((z) => z.name));
  if (zoneNames.size !== checkedZones.length) fail(`${where}: two zones have the same name.`);

  if (!Array.isArray(shelves) || shelves.length < 1 || shelves.length > MAX_SHELVES) {
    fail(`${where}: shelves should be a list of 1 to ${MAX_SHELVES}.`);
  }
  const checkedShelves = shelves.map((shelf, i): Shelf => {
    const at = `${where}, shelf ${i + 1}`;
    if (!isObject(shelf)) fail(`${at} should be an object with a capacity.`);
    const { label = '', capacity, zone = null } = shelf;
    if (typeof label !== 'string') fail(`${at}: label should be text.`);
    if (!isWhole(capacity, 1, MAX_SHELF_CAPACITY)) {
      fail(`${at}: capacity should be a whole number of bottles from 1 to ${MAX_SHELF_CAPACITY}.`);
    }
    if (zone !== null && (typeof zone !== 'string' || !zoneNames.has(zone))) {
      fail(`${at} is in a zone that doesn't exist: ${JSON.stringify(zone)}.`);
    }
    return { label: label.trim(), capacity, zone: zone as string | null };
  });

  if (humidity !== null && !isWhole(humidity, 0, 100)) fail(`${where}: humidity should be a percentage, or left blank.`);

  return {
    id: checkedId,
    name: checkedName,
    shelves: checkedShelves,
    zones: checkedZones,
    humidity: humidity as number | null,
  };
}

function checkBond(bond: unknown, where: string, fail: Fail): Bond {
  if (!isObject(bond)) fail(`${where} should be an object with a name.`);
  return { id: checkId(bond['id'], where, fail), name: checkName(bond['name'], where, fail) };
}

/** An en primeur mark must be for a wine that has bottles in that account. */
function checkEnPrimeur(entry: unknown, where: string, bottles: readonly BondPlacement[], fail: Fail): EnPrimeur {
  if (!isObject(entry)) fail(`${where} should be an object with a bond and a wineId.`);
  const { bond, wineId, expected = null } = entry;
  if (typeof bond !== 'string' || typeof wineId !== 'string') fail(`${where} needs a bond and a wineId.`);
  if (!bottles.some((p) => p.bond === bond && p.wineId === wineId)) {
    fail(`${where} is for iWine ${wineId}, which has no bottles in "${bond}".`);
  }
  if (expected !== null && (typeof expected !== 'string' || expected.length > MAX_EXPECTED_LENGTH)) {
    fail(`${where}: expected should be a short note like "Spring 2027", or left blank.`);
  }
  const note = typeof expected === 'string' ? expected.trim() : '';
  return { bond, wineId, expected: note === '' ? null : note };
}

/** Each fridge shelf's bottles must fit its capacity. */
function checkShelfLoads(fridges: Fridge[], placements: FridgePlacement[], fail: Fail): void {
  const loads = new Map<string, number>();
  for (const p of placements) loads.set(`${p.fridge}|${p.shelf}`, (loads.get(`${p.fridge}|${p.shelf}`) ?? 0) + 1);
  for (const fridge of fridges) {
    fridge.shelves.forEach((shelf, i) => {
      const load = loads.get(`${fridge.id}|${i + 1}`) ?? 0;
      if (load > shelf.capacity) {
        fail(`${fridge.name}, ${shelfName(fridge, i + 1)} holds ${shelf.capacity}, but ${load} bottles are on it.`);
      }
    });
  }
}

/**
 * Checks the whole of storage: every rack and fridge sound, every bottle in a
 * real slot or on a real shelf, no two bottles in one slot, no shelf over
 * capacity.
 */
function check(value: unknown, fail: Fail): Storage {
  if (!isObject(value)) fail('should be an object with "racks" and "placements".');
  const {
    racks = [],
    placements = [],
    fridges = [],
    fridgePlacements = [],
    bonds = [],
    bondPlacements = [],
    enPrimeur = [],
  } = value;
  const lists = { racks, placements, fridges, fridgePlacements, bonds, bondPlacements, enPrimeur };
  for (const [key, list] of Object.entries(lists)) {
    if (!Array.isArray(list)) fail(`"${key}" should be a list.`);
  }

  const checkedRacks = (racks as unknown[]).map((rack, i) => checkRack(rack, `rack ${i + 1}`, fail));
  const checkedFridges = (fridges as unknown[]).map((fridge, i) => checkFridge(fridge, `fridge ${i + 1}`, fail));
  const checkedBonds = (bonds as unknown[]).map((bond, i) => checkBond(bond, `bond account ${i + 1}`, fail));

  const ids = new Set<string>();
  for (const { id } of [...checkedRacks, ...checkedFridges, ...checkedBonds]) {
    if (ids.has(id)) fail(`two places have the id "${id}".`);
    ids.add(id);
  }

  const racksById = new Map(checkedRacks.map((r) => [r.id, r]));
  const taken = new Map<string, string>();
  const checkedPlacements = (placements as unknown[]).map((placement, i): Placement => {
    const where = `placement ${i + 1}`;
    if (!isObject(placement)) fail(`${where} should be an object.`);
    const { wineId, rack: rackId, column, position } = placement;
    if (typeof wineId !== 'string' || wineId.trim() === '') fail(`${where} needs a wineId (iWine).`);
    if (typeof rackId !== 'string') fail(`${where} needs a rack.`);
    const rack = racksById.get(rackId);
    if (!rack) fail(`${where} is in a rack that doesn't exist: "${rackId}".`);
    if (!isWhole(column, 1, rack.columns)) fail(`${where}: column should be 1 to ${rack.columns} in ${rack.name}.`);
    if (!isWhole(position, 1, rack.rows)) fail(`${where}: position should be 1 to ${rack.rows} in ${rack.name}.`);

    const slot = `${rackId}|${column}|${position}`;
    const other = taken.get(slot);
    if (other !== undefined) {
      fail(`${where} and ${other} are both in ${rack.name}, column ${column}, position ${position}.`);
    }
    taken.set(slot, where);
    return { wineId: wineId.trim(), rack: rackId, column, position };
  });

  const fridgesById = new Map(checkedFridges.map((f) => [f.id, f]));
  const checkedFridgePlacements = (fridgePlacements as unknown[]).map((placement, i): FridgePlacement => {
    const where = `fridge placement ${i + 1}`;
    if (!isObject(placement)) fail(`${where} should be an object.`);
    const { wineId, fridge: fridgeId, shelf } = placement;
    if (typeof wineId !== 'string' || wineId.trim() === '') fail(`${where} needs a wineId (iWine).`);
    if (typeof fridgeId !== 'string') fail(`${where} needs a fridge.`);
    const fridge = fridgesById.get(fridgeId);
    if (!fridge) fail(`${where} is in a fridge that doesn't exist: "${fridgeId}".`);
    if (!isWhole(shelf, 1, fridge.shelves.length)) {
      fail(`${where}: shelf should be 1 to ${fridge.shelves.length} in ${fridge.name}.`);
    }
    return { wineId: wineId.trim(), fridge: fridgeId, shelf };
  });
  checkShelfLoads(checkedFridges, checkedFridgePlacements, fail);

  const bondIds = new Set(checkedBonds.map((b) => b.id));
  const checkedBondPlacements = (bondPlacements as unknown[]).map((placement, i): BondPlacement => {
    const where = `bond placement ${i + 1}`;
    if (!isObject(placement)) fail(`${where} should be an object.`);
    const { wineId, bond, case: caseId } = placement;
    if (typeof wineId !== 'string' || wineId.trim() === '') fail(`${where} needs a wineId (iWine).`);
    if (typeof bond !== 'string' || !bondIds.has(bond)) fail(`${where} is in a bond account that doesn't exist: "${bond}".`);
    if (caseId === undefined) return { wineId: wineId.trim(), bond };
    if (typeof caseId !== 'string' || !/^[\w-]{1,64}$/.test(caseId)) fail(`${where}: case should be an id.`);
    return { wineId: wineId.trim(), bond, case: caseId };
  });
  // A case is one wine, in one account, and one of the sizes cases come in.
  const caseOf = new Map<string, BondPlacement>();
  const caseCount = new Map<string, number>();
  for (const placement of checkedBondPlacements) {
    if (placement.case === undefined) continue;
    caseCount.set(placement.case, (caseCount.get(placement.case) ?? 0) + 1);
    const first = caseOf.get(placement.case);
    if (!first) caseOf.set(placement.case, placement);
    else if (first.bond !== placement.bond || first.wineId !== placement.wineId) {
      fail(`case "${placement.case}" holds more than one wine, or sits in more than one account.`);
    }
  }
  for (const [caseId, count] of caseCount) {
    if (!CASE_SIZES.includes(count)) {
      fail(`case "${caseId}" has ${count} bottles; a case holds ${CASE_SIZES.join(', ').replace(/, (\d+)$/, ' or $1')}.`);
    }
  }

  const marked = new Set<string>();
  const checkedEnPrimeur = (enPrimeur as unknown[]).map((entry, i) => {
    const checked = checkEnPrimeur(entry, `en primeur entry ${i + 1}`, checkedBondPlacements, fail);
    const key = `${checked.bond}|${checked.wineId}`;
    if (marked.has(key)) fail(`en primeur entry ${i + 1} repeats a wine already marked in that account.`);
    marked.add(key);
    return checked;
  });

  return {
    racks: checkedRacks,
    placements: checkedPlacements,
    fridges: checkedFridges,
    fridgePlacements: checkedFridgePlacements,
    bonds: checkedBonds,
    bondPlacements: checkedBondPlacements,
    enPrimeur: checkedEnPrimeur,
  };
}

/** Reads data/storage.json, with an error naming what's wrong if it's broken. */
export function parseStorage(json: string): Storage {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new DataFileError(`data/${STORAGE_FILE} is not valid JSON: ${(error as Error).message}.`);
  }
  return check(parsed, (message) => {
    throw new DataFileError(`data/${STORAGE_FILE}: ${message}`);
  });
}

/** The file's contents, laid out to be readable in a diff. */
export function serialiseStorage(storage: Storage): string {
  return `${JSON.stringify(storage, null, 2)}\n`;
}

const failWith: Fail = (message) => {
  throw new StorageError(message);
};

/** An id already used by another kind of storage can't be reused. */
function checkIdFree(storage: Storage, id: string, kind: 'rack' | 'fridge' | 'bond'): void {
  const others = [
    ['rack', storage.racks],
    ['fridge', storage.fridges],
    ['bond account', storage.bonds],
  ] as const;
  for (const [name, list] of others) {
    if (!name.startsWith(kind) && list.some((x) => x.id === id)) failWith(`"${id}" is already a ${name}.`);
  }
}

export type RackInput = Pick<Rack, 'name' | 'columns' | 'rows' | 'columnLabels' | 'flagLabels'>;

/**
 * Adds a rack, or changes one, by id. A rack can't shrink past a bottle: the
 * bottle would have nowhere to be, so the error names it.
 */
export function saveRack(storage: Storage, id: string, input: unknown): Storage {
  if (!isObject(input)) failWith('Send the rack as an object with a name, columns and rows.');
  const rack = checkRack({ ...(input as object), id }, 'The rack', failWith);
  checkIdFree(storage, id, 'rack');

  const stranded = storage.placements.find(
    (p) => p.rack === id && (p.column > rack.columns || p.position > rack.rows),
  );
  if (stranded) {
    failWith(
      `${rack.name} can't be that small: a bottle is in column ${stranded.column}, position ${stranded.position}. ` +
        'Move it first.',
    );
  }

  const exists = storage.racks.some((r) => r.id === id);
  return {
    ...storage,
    racks: exists ? storage.racks.map((r) => (r.id === id ? rack : r)) : [...storage.racks, rack],
  };
}

export type Slot = { column: number; position: number };

/**
 * Somewhere a bottle can be moved from or to: a rack slot, or a fridge
 * shelf. On a shelf, `wineId` picks out one bottle: the one being moved, or
 * the one to swap with. Without it, a destination shelf means its free space.
 * Bond isn't a place a bottle can be moved to or from here.
 */
export type Place =
  | { kind: 'rack'; rack: string; column: number; position: number }
  | { kind: 'fridge'; fridge: string; shelf: number; wineId?: string };

/** "Wine rack · France 1 · pos 3", or "Left fridge · Fizz". */
export function describePlace(storage: Storage, place: Place): string {
  if (place.kind === 'rack') {
    const rack = storage.racks.find((r) => r.id === place.rack);
    return rack ? describePlacement(rack, { wineId: '', ...place }) : place.rack;
  }
  const fridge = storage.fridges.find((f) => f.id === place.fridge);
  return fridge ? `${fridge.name} · ${shelfName(fridge, place.shelf)}` : place.fridge;
}

function checkPlace(storage: Storage, value: unknown, which: string): Place {
  if (!isObject(value)) failWith(`Say where the bottle is moving ${which}.`);
  if (value['kind'] === 'rack') {
    const rack = storage.racks.find((r) => r.id === value['rack']);
    if (!rack) failWith(`There's no rack "${String(value['rack'])}".`);
    const { column, position } = value;
    if (!isWhole(column, 1, rack.columns) || !isWhole(position, 1, rack.rows)) {
      failWith(`The slot it's moving ${which} isn't in ${rack.name}.`);
    }
    return { kind: 'rack', rack: rack.id, column, position };
  }
  if (value['kind'] === 'fridge') {
    const fridge = storage.fridges.find((f) => f.id === value['fridge']);
    if (!fridge) failWith(`There's no fridge "${String(value['fridge'])}".`);
    const { shelf, wineId } = value;
    if (!isWhole(shelf, 1, fridge.shelves.length)) failWith(`The shelf it's moving ${which} isn't in ${fridge.name}.`);
    if (wineId !== undefined && typeof wineId !== 'string') failWith('wineId should be an iWine.');
    return { kind: 'fridge', fridge: fridge.id, shelf, ...(wineId === undefined ? {} : { wineId }) };
  }
  failWith(`Bottles can only move ${which} a rack or a fridge.`);
}

/**
 * Moves one bottle between rack slots and fridge shelves, within a rack or
 * fridge or between them. A destination with a bottle in it (a filled slot,
 * or a bottle picked out on a shelf) swaps the two; an empty slot, or a
 * shelf's free space, just takes the bottle, if the shelf has room. Moving a
 * bottle onto its own place changes nothing.
 */
export function moveBottle(storage: Storage, move: unknown): Storage {
  if (!isObject(move)) failWith('Send the move as { from, to }.');
  const to = checkPlace(storage, move['to'], 'to');
  const rawFrom = move['from'];
  if (isObject(rawFrom) && rawFrom['kind'] === 'unassigned') {
    if (typeof rawFrom['wineId'] !== 'string') failWith('An unassigned bottle needs its wineId.');
    return placeUnassigned(storage, rawFrom['wineId'], to);
  }
  const from = checkPlace(storage, rawFrom, 'from');

  const placements = [...storage.placements];
  const fridgePlacements = [...storage.fridgePlacements];

  /** Index of the bottle at a place, in its list; -1 for an empty slot or a shelf's free space. */
  const find = (place: Place): number =>
    place.kind === 'rack'
      ? placements.findIndex((p) => p.rack === place.rack && p.column === place.column && p.position === place.position)
      : place.wineId === undefined
        ? -1
        : fridgePlacements.findIndex(
            (p) => p.fridge === place.fridge && p.shelf === place.shelf && p.wineId === place.wineId,
          );

  const source = find(from);
  if (source === -1) failWith(`There's no bottle to move at ${describePlace(storage, from)}.`);
  const target = find(to);
  if (to.kind === 'fridge' && to.wineId !== undefined && target === -1) {
    failWith(`That bottle isn't on ${describePlace(storage, to)} any more.`);
  }

  const sameShelf = from.kind === 'fridge' && to.kind === 'fridge' && from.fridge === to.fridge && from.shelf === to.shelf;
  const sameSlot = from.kind === 'rack' && to.kind === 'rack' && source === target;
  if (sameShelf || sameSlot) return storage;

  const movingWine = (from.kind === 'rack' ? placements : fridgePlacements)[source]!.wineId;
  const displacedWine = target === -1 ? null : (to.kind === 'rack' ? placements : fridgePlacements)[target]!.wineId;

  if (to.kind === 'fridge' && displacedWine === null) {
    const fridge = storage.fridges.find((f) => f.id === to.fridge)!;
    const load = fridgePlacements.filter((p) => p.fridge === to.fridge && p.shelf === to.shelf).length;
    if (load >= fridge.shelves[to.shelf - 1]!.capacity) {
      failWith(`${describePlace(storage, to)} is full. Drop the bottle onto one already there to swap them.`);
    }
  }

  /** Puts `wineId` at `place`: into the entry at `index` of its list, or as a new entry. */
  const set = (place: Place, wineId: string, index?: number) => {
    if (place.kind === 'rack') {
      const entry = { wineId, rack: place.rack, column: place.column, position: place.position };
      if (index === undefined) placements.push(entry);
      else placements[index] = entry;
    } else {
      const entry = { wineId, fridge: place.fridge, shelf: place.shelf };
      if (index === undefined) fridgePlacements.push(entry);
      else fridgePlacements[index] = entry;
    }
  };

  if (displacedWine !== null) {
    // A swap: each bottle takes the other's entry, so both lists keep their length.
    set(to, movingWine, target);
    set(from, displacedWine, source);
  } else {
    // A move: out of the source's list, onto the end of the destination's.
    (from.kind === 'rack' ? placements : fridgePlacements).splice(source, 1);
    set(to, movingWine);
  }

  return { ...storage, placements, fridgePlacements };
}

/**
 * Gives an unassigned bottle (in stock, but not placed anywhere) a place. An
 * empty slot or a shelf with room takes it; a bottle already there swaps
 * with it, and so becomes unassigned in its turn. Whether the wine has an
 * unassigned bottle to place is for the caller, which knows the stock.
 */
function placeUnassigned(storage: Storage, wineId: string, to: Place): Storage {
  const placements = [...storage.placements];
  const fridgePlacements = [...storage.fridgePlacements];
  if (to.kind === 'rack') {
    const at = placements.findIndex((p) => p.rack === to.rack && p.column === to.column && p.position === to.position);
    const entry = { wineId, rack: to.rack, column: to.column, position: to.position };
    if (at === -1) placements.push(entry);
    else placements[at] = entry;
  } else {
    const entry = { wineId, fridge: to.fridge, shelf: to.shelf };
    if (to.wineId !== undefined) {
      const at = fridgePlacements.findIndex((p) => p.fridge === to.fridge && p.shelf === to.shelf && p.wineId === to.wineId);
      if (at === -1) failWith(`That bottle isn't on ${describePlace(storage, to)} any more.`);
      fridgePlacements[at] = entry;
    } else {
      const fridge = storage.fridges.find((f) => f.id === to.fridge)!;
      const load = fridgePlacements.filter((p) => p.fridge === to.fridge && p.shelf === to.shelf).length;
      if (load >= fridge.shelves[to.shelf - 1]!.capacity) {
        failWith(`${describePlace(storage, to)} is full. Drop the bottle onto one already there to swap them.`);
      }
      fridgePlacements.push(entry);
    }
  }
  return { ...storage, placements, fridgePlacements };
}

/** Where a move can start: a rack slot, a fridge shelf, or the bottles still waiting for a place. */
export type MoveFrom = Place | { kind: 'unassigned'; wineId: string };

/**
 * A wine with bottles, in stock or on order, that aren't placed anywhere.
 * `onOrder` of the `count` are on order: en primeur, say, that wants a place
 * in bond.
 */
export type Unassigned = { wineId: string; count: number; onOrder: number };

/**
 * Bottles held, in stock or on order, with no place: a wine's bottles less
 * its placements. Placements use up the bottles on order first, as en primeur
 * sits in bond before it's in stock, so what's left on order is what's
 * still to be put in bond.
 */
export function unassignedBottles(
  storage: Storage,
  wines: readonly { id: string; inStock: number; pending: number }[],
): Unassigned[] {
  const placed = locationsByWine(storage);
  const stock = new Map<string, { inStock: number; pending: number }>();
  for (const w of wines) {
    const s = stock.get(w.id) ?? { inStock: 0, pending: 0 };
    stock.set(w.id, { inStock: s.inStock + w.inStock, pending: s.pending + w.pending });
  }
  return [...stock]
    .map(([wineId, s]) => {
      const n = placed.get(wineId)?.length ?? 0;
      const count = s.inStock + s.pending - n;
      return { wineId, count, onOrder: Math.min(count, Math.max(0, s.pending - n)) };
    })
    .filter((u) => u.count > 0);
}

/** The most bottles added to bond at once: a few cases' worth, enough to stop a typo. */
export const MAX_BOND_ADD = 60;

/**
 * Puts unplaced bottles of a wine into a bond account: { wineId, count,
 * asCase, enPrimeur, expected }. As a case, the count must be a case size and
 * the bottles share a new case id. En primeur marks the wine in that account,
 * with its expected release if given (an existing date is kept when none is).
 * Whether the wine has that many bottles waiting is for the caller, which
 * knows the stock.
 */
export function addToBond(storage: Storage, bondId: string, input: unknown): Storage {
  const bond = storage.bonds.find((b) => b.id === bondId);
  if (!bond) failWith(`There's no bond account "${bondId}".`);
  if (!isObject(input)) failWith('Send the bottles as { wineId, count, asCase, enPrimeur }.');
  const { wineId, count, asCase = false, enPrimeur = false, expected = null } = input;
  if (typeof wineId !== 'string' || !/^\w{1,32}$/.test(wineId)) failWith('wineId should be an iWine.');
  if (!isWhole(count, 1, MAX_BOND_ADD)) failWith(`Add 1 to ${MAX_BOND_ADD} bottles at a time.`);
  if (typeof asCase !== 'boolean' || typeof enPrimeur !== 'boolean') failWith('asCase and enPrimeur should be true or false.');
  if (asCase && !CASE_SIZES.includes(count)) {
    failWith(`A case holds ${CASE_SIZES.join(', ').replace(/, (\d+)$/, ' or $1')} bottles, not ${count}.`);
  }

  const caseId = asCase ? nextCaseId(storage) : undefined;
  const added: BondPlacement[] = Array.from({ length: count }, () =>
    caseId === undefined ? { wineId, bond: bondId } : { wineId, bond: bondId, case: caseId },
  );
  const next: Storage = { ...storage, bondPlacements: [...storage.bondPlacements, ...added] };
  if (!enPrimeur) return next;

  const current = storage.enPrimeur.find((e) => e.bond === bondId && e.wineId === wineId);
  return setEnPrimeur(next, bondId, wineId, { expected: expected ?? current?.expected ?? null });
}

/** "case-9": one past the highest "case-N" in use, so ids stay short and readable. */
function nextCaseId(storage: Storage): string {
  const used = storage.bondPlacements.flatMap((p) => /^case-(\d+)$/.exec(p.case ?? '')?.[1] ?? []).map(Number);
  return `case-${Math.max(0, ...used) + 1}`;
}

/**
 * Moves the bottle in one slot of a rack to another slot of the same rack:
 * moveBottle, for the rack-only endpoint and its callers.
 */
export function moveInRack(storage: Storage, rackId: string, move: unknown): Storage {
  if (!storage.racks.some((r) => r.id === rackId)) failWith(`There's no rack "${rackId}".`);
  if (!isObject(move) || !isObject(move['from']) || !isObject(move['to'])) {
    failWith('Send the move as { from: { column, position }, to: { column, position } }.');
  }
  return moveBottle(storage, {
    from: { kind: 'rack', rack: rackId, ...(move['from'] as object) },
    to: { kind: 'rack', rack: rackId, ...(move['to'] as object) },
  });
}

export type FridgeInput = Pick<Fridge, 'name' | 'shelves' | 'zones' | 'humidity'>;

/**
 * Adds a fridge, or changes one, by id. Removing a shelf or cutting its
 * capacity below the bottles on it is refused, naming the shelf.
 */
export function saveFridge(storage: Storage, id: string, input: unknown): Storage {
  if (!isObject(input)) failWith('Send the fridge as an object with a name and shelves.');
  const fridge = checkFridge({ ...(input as object), id }, 'The fridge', failWith);
  checkIdFree(storage, id, 'fridge');

  const onIt = storage.fridgePlacements.filter((p) => p.fridge === id);
  const beyond = onIt.find((p) => p.shelf > fridge.shelves.length);
  if (beyond) failWith(`${fridge.name} still has bottles on shelf ${beyond.shelf}. Move them before removing it.`);
  checkShelfLoads([fridge], onIt, failWith);

  const exists = storage.fridges.some((f) => f.id === id);
  return {
    ...storage,
    fridges: exists ? storage.fridges.map((f) => (f.id === id ? fridge : f)) : [...storage.fridges, fridge],
  };
}

/** Adds a bond account, or renames one, by id. */
export function saveBond(storage: Storage, id: string, input: unknown): Storage {
  if (!isObject(input)) failWith('Send the bond account as an object with a name.');
  const bond = checkBond({ ...(input as object), id }, 'The bond account', failWith);
  checkIdFree(storage, id, 'bond');
  const exists = storage.bonds.some((b) => b.id === id);
  return {
    ...storage,
    bonds: exists ? storage.bonds.map((b) => (b.id === id ? bond : b)) : [...storage.bonds, bond],
  };
}

/**
 * Marks a wine in a bond account as en primeur, or changes its expected
 * release: { expected: "Spring 2027" } or { expected: null }.
 */
export function setEnPrimeur(storage: Storage, bondId: string, wineId: string, input: unknown): Storage {
  if (!storage.bonds.some((b) => b.id === bondId)) failWith(`There's no bond account "${bondId}".`);
  if (!isObject(input)) failWith('Send { expected: "Spring 2027" }, or { expected: null } if not known.');
  const entry = checkEnPrimeur({ bond: bondId, wineId, expected: input['expected'] ?? null }, 'That wine', storage.bondPlacements, failWith);
  const others = storage.enPrimeur.filter((e) => !(e.bond === bondId && e.wineId === wineId));
  const at = storage.enPrimeur.findIndex((e) => e.bond === bondId && e.wineId === wineId);
  // Keeps its place in the list when it's an update.
  const enPrimeur = at === -1 ? [...others, entry] : storage.enPrimeur.map((e, i) => (i === at ? entry : e));
  return { ...storage, enPrimeur };
}

/** Marks an en primeur wine as arrived: it stays in the account as an ordinary bottle. */
export function clearEnPrimeur(storage: Storage, bondId: string, wineId: string): Storage {
  return { ...storage, enPrimeur: storage.enPrimeur.filter((e) => !(e.bond === bondId && e.wineId === wineId)) };
}

/** "France 1", or "Column 3" when the column has no label. */
export function columnName(rack: Rack, column: number): string {
  return rack.columnLabels[column - 1] || `Column ${column}`;
}

/** "Showpieces", or "Shelf 2" when the shelf has no label. */
export function shelfName(fridge: Fridge, shelf: number): string {
  return fridge.shelves[shelf - 1]?.label || `Shelf ${shelf}`;
}

/** "Wine rack · France 1 · pos 3". */
export function describePlacement(rack: Rack, placement: Placement): string {
  return `${rack.name} · ${columnName(rack, placement.column)} · pos ${placement.position}`;
}

/** "Left fridge · Shelf 2". */
export function describeFridgePlacement(fridge: Fridge, placement: FridgePlacement): string {
  return `${fridge.name} · ${shelfName(fridge, placement.shelf)}`;
}

/** "12°C", or "–" when unset. */
export const formatTemperature = (temperature: number | null) => (temperature === null ? '–' : `${temperature}°C`);

/** One bottle's place, described, with a key that walks storage in order. */
export type Location = { text: string; order: number };

/**
 * Each wine's locations: racks first, then fridges, each in the order they
 * were added, then by column and position, or by shelf from the top.
 */
export function locationsByWine(storage: Storage): Map<string, Location[]> {
  const byWine = new Map<string, Location[]>();
  const add = (wineId: string, location: Location) => {
    const list = byWine.get(wineId) ?? [];
    list.push(location);
    byWine.set(wineId, list);
  };

  const racks = new Map(storage.racks.map((rack, i) => [rack.id, { rack, i }]));
  for (const p of storage.placements) {
    const found = racks.get(p.rack);
    if (found) add(p.wineId, { text: describePlacement(found.rack, p), order: found.i * 1e6 + p.column * 1e3 + p.position });
  }

  const fridges = new Map(storage.fridges.map((fridge, i) => [fridge.id, { fridge, i }]));
  const afterRacks = storage.racks.length * 1e6;
  for (const p of storage.fridgePlacements) {
    const found = fridges.get(p.fridge);
    if (found) add(p.wineId, { text: describeFridgePlacement(found.fridge, p), order: afterRacks + found.i * 1e3 + p.shelf });
  }

  const bonds = new Map(storage.bonds.map((bond, i) => [bond.id, { bond, i }]));
  const afterFridges = afterRacks + storage.fridges.length * 1e3;
  for (const p of storage.bondPlacements) {
    const found = bonds.get(p.bond);
    if (!found) continue;
    const ep = storage.enPrimeur.some((e) => e.bond === p.bond && e.wineId === p.wineId);
    add(p.wineId, { text: `${found.bond.name} · ${ep ? 'En primeur' : 'In bond'}`, order: afterFridges + found.i });
  }

  for (const list of byWine.values()) list.sort((a, b) => a.order - b.order);
  return byWine;
}

/** What CellarTracker's Consumed table says about a wine. */
export type Drunk = {
  /** Bottles logged as consumed. */
  count: number;
  /** ISO date of the latest, when dated. */
  lastDate: string | null;
  /** "Duckhorn Vineyards Cabernet Sauvignon Napa Valley 1997": a wine drunk out of stock has no other name here. */
  name: string;
  /** CellarTracker's Type, "Red": for its colour, for the same reason. */
  style: string;
};

export type StorageProblem = {
  wineId: string;
  /** How many bottles are placed, and how many CellarTracker has in stock or on order. */
  placed: number;
  held: number;
  /**
   * The Consumed table's record of the wine, when it has one: the bottle was
   * drunk, and the place just needs clearing. Null means it's gone from stock
   * with no record of being drunk, which is worth checking in CellarTracker.
   */
  drunk: Drunk | null;
};

/**
 * Wines with more bottles placed than CellarTracker has in stock or on order
 * (en primeur in bond is on order, yet has a place): usually one drunk and
 * logged, but not yet taken out of storage here.
 */
export function overPlaced(
  storage: Storage,
  held: ReadonlyMap<string, number>,
  drunk: ReadonlyMap<string, Drunk> = new Map(),
): StorageProblem[] {
  return [...locationsByWine(storage)]
    .map(([wineId, list]) => ({
      wineId,
      placed: list.length,
      held: held.get(wineId) ?? 0,
      drunk: drunk.get(wineId) ?? null,
    }))
    .filter((p) => p.placed > p.held);
}

/** A bottle to take out of storage: in a rack slot, on a fridge shelf, or in bond. */
export type RemovablePlace = Place | { kind: 'bond'; bond: string; wineId: string; case?: string };

/**
 * Takes bottles out of storage, as when one has been drunk: { places: [...] }.
 * A fridge or bond place names the wine, as those hold bottles without slots.
 * A wine's last bottle out of a bond account also loses its en primeur mark.
 */
export function removeBottles(storage: Storage, input: unknown): Storage {
  if (!isObject(input) || !Array.isArray(input['places']) || input['places'].length === 0) {
    failWith('Send the bottles to take out as { places: [...] }.');
  }
  let placements = [...storage.placements];
  let fridgePlacements = [...storage.fridgePlacements];
  let bondPlacements = [...storage.bondPlacements];

  for (const value of input['places'] as unknown[]) {
    if (isObject(value) && value['kind'] === 'bond') {
      const { bond, wineId } = value;
      // An odd bottle first, so a case stays whole while there's a loose one to take.
      const ofWine = (p: BondPlacement) => p.bond === bond && p.wineId === wineId;
      let at = bondPlacements.findIndex((p) => ofWine(p) && p.case === undefined);
      if (at === -1) at = bondPlacements.findIndex(ofWine);
      if (at === -1) failWith(`There's no bottle of iWine ${String(wineId)} in that bond account to take out.`);
      // A bottle taken from a case breaks it: the rest are odd bottles now.
      const broken = bondPlacements[at]!.case;
      bondPlacements = bondPlacements
        .filter((_, i) => i !== at)
        .map((p) => (broken !== undefined && p.case === broken ? { wineId: p.wineId, bond: p.bond } : p));
      continue;
    }
    const place = checkPlace({ ...storage, placements, fridgePlacements }, value, 'from');
    if (place.kind === 'rack') {
      const at = placements.findIndex(
        (p) => p.rack === place.rack && p.column === place.column && p.position === place.position,
      );
      if (at === -1) failWith(`${describePlace(storage, place)} is already empty.`);
      placements = placements.filter((_, i) => i !== at);
    } else {
      const at = fridgePlacements.findIndex(
        (p) => p.fridge === place.fridge && p.shelf === place.shelf && p.wineId === place.wineId,
      );
      if (at === -1) failWith(`That bottle isn't on ${describePlace(storage, place)}.`);
      fridgePlacements = fridgePlacements.filter((_, i) => i !== at);
    }
  }

  const enPrimeur = storage.enPrimeur.filter((e) =>
    bondPlacements.some((p) => p.bond === e.bond && p.wineId === e.wineId),
  );
  return { ...storage, placements, fridgePlacements, bondPlacements, enPrimeur };
}

/**
 * Wines with every bottle in bond: as many placed in bond accounts as
 * CellarTracker has in stock or on order. Hiding these leaves what's in the
 * house, plus any wine not placed anywhere yet.
 */
export function onlyInBond(storage: Storage, held: ReadonlyMap<string, number>): Set<string> {
  const inBond = new Map<string, number>();
  for (const p of storage.bondPlacements) inBond.set(p.wineId, (inBond.get(p.wineId) ?? 0) + 1);
  return new Set([...inBond].filter(([wineId, n]) => n >= (held.get(wineId) ?? 0)).map(([wineId]) => wineId));
}

/** Bottles in bond, and how many of them are en primeur. */
export function bondTotals(storage: Storage): { bottles: number; enPrimeur: number } {
  const ep = new Set(storage.enPrimeur.map((e) => `${e.bond}|${e.wineId}`));
  return {
    bottles: storage.bondPlacements.length,
    enPrimeur: storage.bondPlacements.filter((p) => ep.has(`${p.bond}|${p.wineId}`)).length,
  };
}

/**
 * The problems that still stand once storage has changed on the page: a wine
 * drops out when enough of its bottles have been taken out.
 */
export function standingProblems(problems: readonly StorageProblem[], storage: Storage): StorageProblem[] {
  const byWine = locationsByWine(storage);
  return problems
    .map((p) => ({ ...p, placed: byWine.get(p.wineId)?.length ?? 0 }))
    .filter((p) => p.placed > p.held);
}

/** Every place a wine has bottles: rack slots, fridge shelves (one per bottle) and bond accounts. */
export function placesOfWine(storage: Storage, wineId: string): RemovablePlace[] {
  return [
    ...storage.placements
      .filter((p) => p.wineId === wineId)
      .map((p): RemovablePlace => ({ kind: 'rack', rack: p.rack, column: p.column, position: p.position })),
    ...storage.fridgePlacements
      .filter((p) => p.wineId === wineId)
      .map((p): RemovablePlace => ({ kind: 'fridge', fridge: p.fridge, shelf: p.shelf, wineId })),
    ...storage.bondPlacements
      .filter((p) => p.wineId === wineId)
      .map((p): RemovablePlace => ({ kind: 'bond', bond: p.bond, wineId })),
  ];
}

/** Splits a case in bond into its bottles: they stay in the account, as odd bottles. */
export function splitCase(storage: Storage, bondId: string, caseId: string): Storage {
  if (!storage.bondPlacements.some((p) => p.bond === bondId && p.case === caseId)) {
    failWith("That case isn't in this bond account, or it's already been split.");
  }
  return {
    ...storage,
    bondPlacements: storage.bondPlacements.map((p) =>
      p.bond === bondId && p.case === caseId ? { wineId: p.wineId, bond: p.bond } : p,
    ),
  };
}
