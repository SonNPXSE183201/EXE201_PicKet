"use client";

import { SubmitButton } from "@/core/ui/submit-button";
import { AI_MODELS } from "../ai-settings-form";
import { Field } from "../ui/paper";
import type { AiSettingsView } from "../views/shared";

/* "Khoá & model AI": rotate the Gemini key and/or pick the model. The key is write-only. */
export function AiSettingsForm({ settings, disabled, action }: {
  settings: AiSettingsView["settings"];
  disabled: boolean;
  action: (form: FormData) => Promise<void>;
}) {
  return (
    <form action={action} className="av-form" autoComplete="off">
      <fieldset disabled={disabled}>
        <input type="hidden" name="revision" value={settings.revision} />
        <div className="av-fields">
          <Field label="Model">
            <select name="model" defaultValue={settings.model}>
              {AI_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} — {m.note}</option>)}
            </select>
          </Field>
          <Field label={settings.hasKey ? `Khoá mới (đang dùng …${settings.keyHint})` : "Khoá Gemini API"} grow>
            <input name="key" type="password" autoComplete="new-password" spellCheck={false} maxLength={200}
              pattern="[A-Za-z0-9_\-]{30,200}" required={!settings.hasKey}
              placeholder={settings.hasKey ? "Để trống nếu chỉ đổi model" : "Dán khoá từ Google AI Studio"} />
          </Field>
          <Field label="Lý do thay đổi" grow><input name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: xoay khoá định kỳ" /></Field>
        </div>
        <SubmitButton className="ap-btn">Lưu khoá &amp; model</SubmitButton>
      </fieldset>
    </form>
  );
}
