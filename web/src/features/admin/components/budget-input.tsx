"use client";

import { useState, type ChangeEvent } from "react";
import { sanitizeVndInput } from "../ai-settings-form";

const vndGroups = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

/** Whole-VND field: keeps digits only and shows thousands separators (150.000) while typing. */
export function VndInput({ name, defaultValue, placeholder }: { name: string; defaultValue: number | null; placeholder: string }) {
  const [value, setValue] = useState(defaultValue === null ? "" : vndGroups.format(defaultValue));
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const digits = sanitizeVndInput(event.target.value);
    setValue(digits === "" ? "" : vndGroups.format(Number(digits)));
    event.target.setCustomValidity(digits !== "" && Number(digits) > 1_000_000_000 ? "Tối đa 1.000.000.000 ₫." : "");
  };
  return (
    <input name={name} type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={13}
      value={value} onChange={onChange} placeholder={placeholder} />
  );
}
