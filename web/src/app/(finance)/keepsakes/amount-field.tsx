"use client";

import { useMemo, useState } from "react";
import { Field, MoneyInput } from "@/core/ui/kit";

const MAX_AMOUNT = 9_000_000_000_000;

function groupDigits(value: string) {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function KeepsakeAmountField({ id, initialAmount }: { id: string; initialAmount: number }) {
  const [digits, setDigits] = useState(String(Math.max(0, Math.trunc(initialAmount))));
  const formatted = useMemo(() => groupDigits(digits), [digits]);
  const amount = Number(digits || 0);
  const error = amount > MAX_AMOUNT ? "Số tiền không được vượt quá 9.000.000.000.000 đ." : undefined;

  return (
    <div>
      <Field id={id} label="Giá mua" error={error} helper="Chỉ nhập số tiền không âm.">
        <MoneyInput
          name={`${id}-display`}
          value={formatted}
          onChange={(event) => setDigits(event.target.value.replace(/\D/g, "").slice(0, 14))}
          inputMode="numeric"
          autoComplete="off"
          required
          aria-invalid={error ? true : undefined}
        />
      </Field>
      <input type="hidden" name="amount" value={digits || "0"} />
    </div>
  );
}
