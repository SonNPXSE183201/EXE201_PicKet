import type { ReactNode } from "react";
import { IconTile, type KitTone } from "./primitives";

export function KpiCard({
  label,
  value,
  helper,
  icon,
  tone = "peach",
  delta,
}: {
  label: string;
  value: ReactNode;
  helper?: ReactNode;
  icon: string;
  tone?: KitTone;
  delta?: "income" | "expense" | "neutral";
}) {
  return (
    <article className="uk-kpi-card">
      <div className="uk-kpi-heading">
        <IconTile icon={icon} tone={tone} />
        <span>{label}</span>
      </div>
      <strong className="uk-kpi-value">{value}</strong>
      {helper ? (
        <p className={`uk-kpi-helper${delta ? ` uk-kpi-${delta}` : ""}`}>
          {helper}
        </p>
      ) : null}
    </article>
  );
}
