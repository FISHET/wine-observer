import { useEffect, useMemo, useRef, useState } from 'react';

import { sortRows, type Column, type Direction } from '../table.ts';

type Sort = { key: string; direction: Direction };

/** Text sorts A-Z first; numbers and dates are more useful biggest-first. */
function defaultDirection<T>(column: Column<T>): Direction {
  return column.align === 'right' ? 'desc' : 'asc';
}

type Props<T> = {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  initialSort: Sort;
  /**
   * Called when a row is clicked, as for a pop-up: the row then stays
   * highlighted, rather than a second click clearing it.
   */
  onRowClick?: (row: T) => void;
};

export function DataTable<T>({ rows, columns, rowKey, initialSort, onRowClick }: Props<T>) {
  const [sort, setSort] = useState<Sort>(initialSort);
  /**
   * The row clicked to keep it highlighted, by key so it survives a re-sort.
   * Clicking it again, or anywhere outside the table, clears it.
   */
  const [selected, setSelected] = useState<string | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    if (selected === null) return;
    const clearOutside = (event: MouseEvent) => {
      const target = event.target as Element;
      // A click in a pop-up opened from the row isn't a click away from it.
      if (target.closest?.('dialog')) return;
      if (!tableRef.current?.contains(target)) setSelected(null);
    };
    document.addEventListener('click', clearOutside);
    return () => document.removeEventListener('click', clearOutside);
  }, [selected]);

  const select = (key: string, row: T) => {
    // A drag to copy some text isn't a click on the row.
    if (window.getSelection()?.toString()) return;
    if (onRowClick) {
      setSelected(key);
      onRowClick(row);
    } else {
      setSelected((current) => (current === key ? null : key));
    }
  };

  const sorted = useMemo(() => {
    const column = columns.find((c) => c.key === sort.key) ?? columns[0]!;
    return sortRows(rows, column, sort.direction);
  }, [rows, columns, sort]);

  const toggle = (column: Column<T>) => {
    setSort((current) =>
      current.key === column.key
        ? { key: column.key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key: column.key, direction: defaultDirection(column) },
    );
  };

  return (
    // On a phone the table scrolls sideways in here, rather than widening the whole page.
    <div className="table-scroll">
      <table className="wines" ref={tableRef}>
        <thead>
          <tr>
            {columns.map((column) => {
              const active = sort.key === column.key;
              return (
                <th
                  key={column.key}
                  className={`${column.align}${active ? ' sorted' : ''}`}
                  aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button type="button" onClick={() => toggle(column)}>
                    {column.label}
                    <span className="arrow">{active ? (sort.direction === 'asc' ? '↑' : '↓') : ''}</span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const key = rowKey(row);
            const isSelected = key === selected;
            return (
              <tr
                key={key}
                className={isSelected ? 'selected' : undefined}
                aria-selected={isSelected}
                onClick={() => select(key, row)}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`col-${column.key} ${column.align}${column.wrap ? ' wrap' : ''}`}
                    title={column.title?.(row)}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
