"use client";

import { SubmitButton } from "@/core/ui/submit-button";
import { AI_PRICING_URL, aiModelOptions } from "../ai-settings-form";
import { Field } from "../ui/paper";
import type { AiSettingsView } from "../views/shared";

/* "Khoá & model AI": rotate the Gemini key and/or pick the model. The key is write-only.
   Models come live from Google for the stored key; without a list the admin types the model id. */
export function AiSettingsForm({ settings, models, disabled, action }: {
  settings: AiSettingsView["settings"];
  models: AiSettingsView["models"];
  disabled: boolean;
  action: (form: FormData) => Promise<void>;
}) {
  const options = aiModelOptions(models, settings.model);
  return (
    <form action={action} className="av-form" autoComplete="off">
      <fieldset disabled={disabled}>
        <input type="hidden" name="revision" value={settings.revision} />
        <div className="av-ai-fields">
          <Field label={options.length ? `Model (${options.length} model Google đang mở)` : "Model"}>
            {options.length ? (
              <select name="model" defaultValue={settings.model}>
                {options.map((m) => <option key={m.id} value={m.id}>{m.displayName === m.id ? m.id : `${m.displayName} · ${m.id}`}</option>)}
              </select>
            ) : (
              <input name="model" defaultValue={settings.model} required spellCheck={false} pattern="gemini-[a-z0-9][a-z0-9.\-]{2,60}"
                title="Mã model Gemini, ví dụ gemini-3.5-flash-lite" />
            )}
            <a className="av-ai-link" href={AI_PRICING_URL} target="_blank" rel="noreferrer">Xem giá hiện tại của Google</a>
          </Field>
          <Field label={settings.hasKey ? `Khoá mới (đang dùng …${settings.keyHint})` : "Khoá Gemini API"}>
            <input name="key" type="password" autoComplete="new-password" spellCheck={false} maxLength={200}
              pattern="[A-Za-z0-9._\-]{30,200}" required={!settings.hasKey} title="30–200 ký tự: chữ, số, dấu chấm, gạch dưới hoặc gạch ngang"
              placeholder={settings.hasKey ? "Để trống nếu chỉ đổi model" : "Dán khoá từ Google AI Studio"} />
          </Field>
          <Field label="Lý do thay đổi"><input name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: xoay khoá định kỳ" /></Field>
        </div>
        <SubmitButton className="ap-btn av-ai-submit">Lưu khoá &amp; model</SubmitButton>
      </fieldset>
    </form>
  );
}
