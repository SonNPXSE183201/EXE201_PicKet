import type { ReactNode } from "react";
import { IconTile, type KitTone } from "./primitives";

export type DataColumn<Row> = {
  key: string;
  label: string;
  align?: "left" | "right";
  className?: string;
  render: (row: Row) => ReactNode;
};

export function DataTable<Row>({
  rows,
  columns,
  rowKey,
  caption,
  empty,
}: {
  rows: readonly Row[];
  columns: readonly DataColumn<Row>[];
  rowKey: (row: Row) => string;
  caption: string;
  empty?: ReactNode;
}) {
  if (!rows.length) {
    return <div className="uk-table-empty">{empty}</div>;
  }

  return (
    <div className="uk-table-wrap">
      <table className="uk-table" aria-label={caption}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`${column.align === "right" ? "is-right " : ""}${column.className ?? ""}`.trim() || undefined}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  data-label={column.label}
                  className={`${column.align === "right" ? "is-right " : ""}${column.className ?? ""}`.trim()}
                >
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

export function TableIdentity({
  title,
  secondary,
  icon,
  tone = "peach",
}: {
  title: string;
  secondary?: string;
  icon: string;
  tone?: KitTone;
}) {
  return (
    <span className="uk-table-identity">
      <IconTile icon={icon} tone={tone} />
      <span className="uk-table-identity-copy">
        <strong>{title}</strong>
        {secondary ? <small>{secondary}</small> : null}
      </span>
    </span>
  );
}

export function TableAmount({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: "income" | "expense" | "neutral";
}) {
  return (
    <strong className={`uk-table-amount${tone ? ` uk-amount-${tone}` : ""}`}>
      {children}
    </strong>
  );
}
