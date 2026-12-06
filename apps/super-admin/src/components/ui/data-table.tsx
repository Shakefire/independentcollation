import type { ReactNode } from "react";

export type Column<T> = {
  key: string;
  header: string;
  className?: string;
  render: (row: T) => ReactNode;
};

export function DataTable<T extends object>({
  columns,
  rows,
  onRowClick,
  rowKey,
}: {
  columns: Column<T>[];
  rows: T[];
  onRowClick?: (row: T) => void;
  rowKey?: (row: T, index: number) => string;
}) {
  return (
    <div className="overflow-x-auto border border-line">
      <table className="min-w-full border-collapse text-left text-sm">
        <thead className="bg-[#fafafa] text-muted">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`whitespace-nowrap border-b border-line px-3 py-3 font-semibold ${column.className ?? ""}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={
                rowKey?.(row, index) ??
                ("id" in row && typeof (row as { id?: unknown }).id === "string"
                  ? (row as { id: string }).id
                  : String(index))
              }
              className={`border-b border-line last:border-b-0 ${
                onRowClick ? "cursor-pointer hover:bg-pine-soft/40" : ""
              }`}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((column) => (
                <td key={column.key} className={`px-3 py-3 align-middle text-ink ${column.className ?? ""}`}>
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
