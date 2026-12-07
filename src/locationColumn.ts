/**
 * The cellar table's Location column: where each wine's bottles are, in a
 * rack slot or on a fridge shelf, from data/storage.json. Built per render,
 * as it depends on the storage as well as the row.
 */
import { locationsByWine, type Storage } from './storage.ts';
import { EMPTY, type Column } from './table.ts';
import type { Wine } from './wine.ts';

export function locationColumn(storage: Storage): Column<Wine> {
  const byWine = locationsByWine(storage);
  const places = (wine: Wine) => byWine.get(wine.id) ?? [];

  return {
    key: 'location',
    label: 'Location',
    align: 'left',
    // Racks, then fridges; within a rack by column and position, within a fridge by shelf.
    sortValue: (wine) => places(wine)[0]?.order ?? null,
    render: (wine) => {
      const list = places(wine);
      if (list.length === 0) return EMPTY;
      return list.length === 1 ? list[0]!.text : `${list[0]!.text} +${list.length - 1}`;
    },
    title: (wine) => {
      const list = places(wine);
      return list.length > 1 ? list.map((p) => p.text).join('\n') : undefined;
    },
  };
}
