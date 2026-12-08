"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { sanitizeBudgetInput } from "../ai-settings-form";

function message(value: string) {
  if (value === "") return "";
  const amount = Number(value.replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return "Ngân sách phải lớn hơn 0 USD.";
  if (amount > 100000) return "Ngân sách tối đa 100.000 USD.";
  return "";
}

/** Monthly budget field: a text box so browsers cannot let through `-`, `e` or an empty invalid number. */
export function BudgetInput({ defaultValue }: { defaultValue: number | null }) {
  const [value, setValue] = useState(defaultValue === null ? "" : String(defaultValue));
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = sanitizeBudgetInput(event.target.value);
    event.target.setCustomValidity(message(next));
    setValue(next);
  };
  const onInvalid = (event: FormEvent<HTMLInputElement>) => event.currentTarget.setCustomValidity(message(event.currentTarget.value) || "Nhập số USD, ví dụ 10 hoặc 12,5.");
  return (
    <input name="budgetUsd" type="text" inputMode="decimal" autoComplete="off" spellCheck={false} maxLength={9}
      pattern="\d{1,6}([.,]\d{1,2})?" value={value} onChange={onChange} onInvalid={onInvalid}
      placeholder="Ví dụ 10 hoặc 12,5 · để trống để tắt cảnh báo" aria-describedby="ai-budget-hint" />
  );
}
