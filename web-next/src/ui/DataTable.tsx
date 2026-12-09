import type { ReactNode } from 'react';

// Rows of a database as a plain table (spec 033, T050; mockup D3): a muted
// header, a hairline under every row, and a muted line below. Wider than the page column it scrolls sideways inside
// itself, so a phone keeps the page still; a cell keeps to one line, or a
// phone would stack its words one per line. What a cell holds is the
// caller's: text, a link. Owns its look: no className or style from where it
// is used.

export type DataColumn = { key: string; label: string };
export type DataRow = { key: string; cells: ReactNode[] };

export type DataTableProps = {
  /** What the table is, already translated: its accessible name. */
  label: string;
  columns: DataColumn[];
  rows: DataRow[];
  /** Under the table, muted: the row count. */
  footer?: ReactNode;
  /** In place of the rows when there are none, already translated. */
  empty: string;
};

export function DataTable({ label, columns, rows, footer, empty }: DataTableProps) {
  return (
    <div>
      <div className="overflow-x-auto">
        <table aria-label={label} className="w-full border-collapse">
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className="border-b-(length:--border-width-hairline) border-border-default px-150 py-100 text-left text-xs whitespace-nowrap text-text-muted"
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                {r.cells.map((cell, i) => (
                  <td
                    key={columns[i]?.key ?? i}
                    className="border-b-(length:--border-width-hairline) border-border-default px-150 py-100 text-sm whitespace-nowrap text-text-default"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="px-150 py-150 text-sm text-text-muted">{empty}</p>}
      {footer && <p className="px-150 py-100 text-xs text-text-muted">{footer}</p>}
    </div>
  );
}
