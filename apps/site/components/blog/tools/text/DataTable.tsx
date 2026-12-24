"use client";

import { useState } from "react";
import { Choice } from "./shared";

type Cell = string | number | boolean;

function compare(a: Cell, b: Cell) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(b) - Number(a);
  return String(a).localeCompare(String(b), "en", { numeric: true });
}

const label = (cell: Cell) => (cell === true ? "Yes" : cell === false ? "No" : String(cell));

function show(cell: Cell) {
  if (typeof cell === "number") return cell.toLocaleString("en-US", { maximumFractionDigits: 6 });
  if (typeof cell !== "boolean") return cell;
  return (
    <span className="tt-mark" data-yes={cell}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={cell ? "M3 8.5l3.2 3.2L13 4.8" : "M4 4l8 8M12 4l-8 8"} />
      </svg>
      <span className="tt-sr">{label(cell)}</span>
    </span>
  );
}

export function DataTable({ columns, rows, filterBy, note }: {
  columns: string[];
  rows: (string | number | boolean)[][];
  filterBy?: string;
  note?: string;
}) {
  const [sort, setSort] = useState<{ column: number; dir: 1 | -1 } | null>(null);
  const [filter, setFilter] = useState("");
  const filterColumn = filterBy ? columns.indexOf(filterBy) : -1;
  const chips = filterColumn < 0 ? [] : [...new Set(rows.map((r) => label(r[filterColumn])))];
  const shown = rows.filter((r) => !filter || label(r[filterColumn]) === filter);
  if (sort) shown.sort((a, b) => compare(a[sort.column], b[sort.column]) * sort.dir);

  return (
    <div className="tt tt-data">
      {chips.length > 1 && (
        <Choice label={`Filter by ${filterBy}`} value={filter} onChange={setFilter} options={[["", "All"], ...chips.map((c) => [c, c] as const)]} />
      )}
      <div className="tt-scroller" tabIndex={0} role="region" aria-label={`Table: ${columns.join(", ")}`}>
        <table>
          <thead>
            <tr>
              {columns.map((column, i) => (
                <th key={i} scope="col" aria-sort={sort?.column === i ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                  <button type="button" onClick={() => setSort({ column: i, dir: sort?.column === i && sort.dir === 1 ? -1 : 1 })}>
                    {column}
                    <span aria-hidden>{sort?.column === i ? (sort.dir === 1 ? "↑" : "↓") : "↕"}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, r) => (
              <tr key={r}>
                {row.map((cell, i) => (i ? <td key={i}>{show(cell)}</td> : <th key={i} scope="row">{show(cell)}</th>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tt-sr" aria-live="polite">{shown.length} rows shown</p>
      {note && <p className="tt-hint">{note}</p>}
    </div>
  );
}
