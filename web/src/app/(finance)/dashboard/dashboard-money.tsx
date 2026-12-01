"use client";

import { useBalancePrivacy } from "../balance-privacy";

export function DashboardMoney({
  value,
  sign = "",
  className,
}: {
  value: string;
  sign?: string;
  className?: string;
}) {
  const { hidden } = useBalancePrivacy();
  const normalized = value.replace(/\u00a0/g, " ").trim();
  const match = normalized.match(/^(.*\S)\s+([^\s]+)$/u);
  const number = match?.[1] ?? normalized;
  const rawUnit = match?.[2] ?? "đ";
  const unit = rawUnit === "₫" || rawUnit === "VND" ? "đ" : rawUnit;

  return (
    <span className={`dsh-money${className ? ` ${className}` : ""}`}>
      {hidden ? (
        <span aria-label="Số tiền đã được ẩn">••••••</span>
      ) : (
        <>
          {sign ? <span className="dsh-money-sign">{sign}</span> : null}
          <span>{number}</span>
          <span className="dsh-money-unit">{unit}</span>
        </>
      )}
    </span>
  );
}
