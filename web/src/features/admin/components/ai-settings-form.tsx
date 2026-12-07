"use client";

import { useRef, useState } from "react";
import { SubmitButton } from "@/core/ui/submit-button";
import { AI_PRICING_URL, aiModelOptions, aiModelPrice } from "../ai-settings-form";
import { Field } from "../ui/paper";
import type { AiSettingsView } from "../views/shared";

/* "Khoá & model AI": rotate the Gemini key and/or pick the model. The key is write-only.
   Models are the ones the stored key can call now, with Google's price; they open in a dialog.
   Without a list the admin types the model id. */
export function AiSettingsForm({ settings, models, disabled, action }: {
  settings: AiSettingsView["settings"];
  models: AiSettingsView["models"];
  disabled: boolean;
  action: (form: FormData) => Promise<void>;
}) {
  const options = aiModelOptions(models, settings.model);
  const [model, setModel] = useState(settings.model);
  const dialog = useRef<HTMLDialogElement>(null);
  const picked = options.find((m) => m.id === model);
  return (
    <form action={action} className="av-form" autoComplete="off">
      <fieldset disabled={disabled}>
        <input type="hidden" name="revision" value={settings.revision} />
        <div className="av-ai-fields">
          {options.length ? (
            <div className="ap-field">
              <span>Model ({options.length} model đang gọi được)</span>
              <input type="hidden" name="model" value={model} />
              <button type="button" className="av-ai-pick" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
                <b>{picked && picked.displayName !== picked.id ? picked.displayName : model}</b>
                <small>{picked ? aiModelPrice(picked) : model}</small>
                <span className="av-ai-pick-cta">Đổi</span>
              </button>
              <a className="av-ai-link" href={AI_PRICING_URL} target="_blank" rel="noreferrer">Bảng giá gốc của Google</a>
            </div>
          ) : (
            <Field label="Model">
              <input name="model" defaultValue={settings.model} required spellCheck={false} pattern="gemini-[a-z0-9][a-z0-9.\-]{2,60}"
                title="Mã model Gemini, ví dụ gemini-3.5-flash-lite" />
              <a className="av-ai-link" href={AI_PRICING_URL} target="_blank" rel="noreferrer">Xem giá hiện tại của Google</a>
            </Field>
          )}
          <Field label={settings.hasKey ? `Khoá mới (đang dùng …${settings.keyHint})` : "Khoá Gemini API"}>
            <input name="key" type="password" autoComplete="new-password" spellCheck={false} maxLength={200}
              pattern="[A-Za-z0-9._\-]{30,200}" required={!settings.hasKey} title="30–200 ký tự: chữ, số, dấu chấm, gạch dưới hoặc gạch ngang"
              placeholder={settings.hasKey ? "Để trống nếu chỉ đổi model" : "Dán khoá từ Google AI Studio"} />
          </Field>
          <Field label="Lý do thay đổi"><input name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: xoay khoá định kỳ" /></Field>
        </div>
        <SubmitButton className="ap-btn av-ai-submit">Lưu khoá &amp; model</SubmitButton>
      </fieldset>
      {options.length > 0 && (
        <dialog ref={dialog} className="av-ai-dialog" aria-labelledby="av-ai-dialog-title"
          onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
          <header>
            <div>
              <h3 id="av-ai-dialog-title">Chọn model Gemini</h3>
              <p>Chỉ hiện model khoá hiện tại gọi được. Giá USD mỗi 1M token (gói trả phí, Standard), lấy từ trang giá của Google.</p>
            </div>
            <button type="button" className="ap-btn is-ghost av-ai-close" onClick={() => dialog.current?.close()} aria-label="Đóng">✕</button>
          </header>
          <div className="av-ai-options" role="radiogroup" aria-labelledby="av-ai-dialog-title">
            {options.map((m) => (
              <label key={m.id} className="av-ai-option">
                <input type="radio" name="model-choice" value={m.id} checked={m.id === model}
                  onChange={() => { setModel(m.id); dialog.current?.close(); }} />
                <span className="av-ai-option-name"><b>{m.displayName}</b><code>{m.id}</code></span>
                <span className="av-ai-option-price">{aiModelPrice(m)}{m.priceNote && <small>{m.priceNote}</small>}</span>
              </label>
            ))}
          </div>
        </dialog>
      )}
    </form>
  );
}
