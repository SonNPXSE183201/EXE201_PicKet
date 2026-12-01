"use client";

import { useState, type ChangeEvent, type FocusEvent } from "react";
import { MoneyInput } from "@/core/ui/kit";

function digitsOnly(value: string | number | undefined) {
  return String(value ?? "").replace(/\D/g, "");
}

function grouped(value: string) {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function FormattedMoneyField({
  id,
  label,
  name,
  defaultValue,
  value,
  onValueChange,
  required = false,
  min = 0,
  max,
  currency = "đ",
  helper,
}: {
  id: string;
  label: string;
  name: string;
  defaultValue?: string | number;
  value?: string | number;
  onValueChange?: (value: string) => void;
  required?: boolean;
  min?: number;
  max?: number;
  currency?: string;
  helper?: string;
}) {
  const [internalValue, setInternalValue] = useState(() =>
    digitsOnly(defaultValue),
  );
  const [error, setError] = useState("");
  const raw = value === undefined ? internalValue : digitsOnly(value);
  const helpId = helper ? id + "-help" : undefined;
  const errorId = error ? id + "-error" : undefined;

  function validate(next: string) {
    if (!next) return required ? "Vui lòng nhập số tiền." : "";
    const amount = Number(next);
    if (amount < min) return "Số tiền phải lớn hơn 0.";
    if (max !== undefined && amount > max) {
      return "Số tiền vượt quá giới hạn cho phép.";
    }
    return "";
  }

  function update(event: ChangeEvent<HTMLInputElement>) {
    const next = digitsOnly(event.currentTarget.value);
    if (value === undefined) setInternalValue(next);
    onValueChange?.(next);
    const nextError = validate(next);
    setError(nextError);
    event.currentTarget.setCustomValidity(nextError);
  }

  function validateInput(event: FocusEvent<HTMLInputElement>) {
    const nextError = validate(raw);
    setError(nextError);
    event.currentTarget.setCustomValidity(nextError);
  }

  return (
    <>
      <div className="uk-field">
        <label htmlFor={id}>{label}</label>
        <MoneyInput
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={18}
          value={grouped(raw)}
          onChange={update}
          onBlur={validateInput}
          required={required}
          aria-describedby={[helpId, errorId].filter(Boolean).join(" ") || undefined}
          aria-invalid={error ? true : undefined}
          currency={currency}
        />
        {helper ? (
          <small className="uk-field-helper" id={helpId}>
            {helper}
          </small>
        ) : null}
        {error ? (
          <small className="uk-field-error" id={errorId} role="alert">
            {error}
          </small>
        ) : null}
      </div>
      <input type="hidden" name={name} value={raw} />
    </>
  );
}
