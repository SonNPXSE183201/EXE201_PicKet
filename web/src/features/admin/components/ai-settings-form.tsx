"use client";

import { SubmitButton } from "@/core/ui/submit-button";
import { AI_PRICING_URL, aiModelOptions, aiModelPriceShort } from "../ai-settings-form";
import { AdminIcon } from "../ui/admin-icon";
import { Field } from "../ui/paper";
import type { AiSettingsView } from "../views/shared";
import { AdminDialog } from "./admin-dialog";

/* "Khoá & model AI": the card shows the live setting; editing happens in this dialog.
   Models are the ones the stored key can call now, with Google's price; without a list the
   admin types the model id. The key is write-only. A failed save reopens the dialog with the
   error; a successful one changes the revision, which remounts this component closed. */
export function AiSettingsForm({ settings, models, disabled, action, error }: {
  settings: AiSettingsView["settings"];
  models: AiSettingsView["models"];
  disabled: boolean;
  action: (form: FormData) => Promise<void>;
  error?: string;
}) {
  const options = aiModelOptions(models, settings.model);
  return (
    <AdminDialog title="Chỉnh sửa khoá & model AI" size="wide" sheet defaultOpen={!!error}
      trigger={<><span className="ai-action-icon"><AdminIcon name="key" size={18} /></span><span className="ai-action-text"><b>Chỉnh sửa</b></span></>} triggerLabel="Chỉnh sửa khoá và model AI" triggerClassName="ai-action av-ai-edit">
      {(close) => (
        <form action={action} className="av-ai-form" autoComplete="off">
          <fieldset disabled={disabled}>
            <input type="hidden" name="revision" value={settings.revision} />
            {error && <p className="av-error" role="alert">{error}</p>}
            {disabled && <p className="av-error" role="alert">Cần xác thực MFA trước khi lưu thay đổi.</p>}
            <section className="av-ai-section" aria-labelledby="av-ai-model-title">
              <div className="av-ai-section-head">
                <h3 id="av-ai-model-title">Model {options.length > 0 && <span>{options.length} model khả dụng</span>}</h3>
                <span className="av-ai-legend">USD vào / ra mỗi 1M token · <a href={AI_PRICING_URL} target="_blank" rel="noreferrer">Bảng giá Google</a></span>
              </div>
              {options.length ? (
                <div className="av-ai-options" role="radiogroup" aria-labelledby="av-ai-model-title">
                  {options.map((m) => (
                    <label key={m.id} className="av-ai-option" title={m.priceNote}>
                      <input type="radio" name="model" value={m.id} defaultChecked={m.id === settings.model} required />
                      <span className="av-ai-option-name"><b>{m.displayName}</b><code>{m.id}</code></span>
                      <span className="av-ai-option-price">{aiModelPriceShort(m)}{m.priceNote && <small>Sắp đổi giá</small>}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <Field label="Mã model">
                  <input name="model" defaultValue={settings.model} required spellCheck={false} pattern="gemini-[a-z0-9][a-z0-9.\-]{2,60}"
                    title="Mã model Gemini, ví dụ gemini-3.5-flash-lite" />
                </Field>
              )}
            </section>
            <div className="av-ai-pair">
              <Field label={settings.hasKey ? `Khoá mới · đang dùng …${settings.keyHint}` : "Khoá Gemini API"}>
                <input name="key" type="password" autoComplete="new-password" spellCheck={false} maxLength={200}
                  pattern="[A-Za-z0-9._\-]{30,200}" required={!settings.hasKey} title="30–200 ký tự: chữ, số, dấu chấm, gạch dưới hoặc gạch ngang"
                  placeholder={settings.hasKey ? "Để trống nếu chỉ đổi model" : "Dán khoá từ Google AI Studio"} />
              </Field>
              <Field label="Lý do thay đổi"><input name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: xoay khoá định kỳ" /></Field>
            </div>
            <div className="av-ai-foot">
              <p>Google gọi thử model bằng khoá trước khi lưu. Khoá mã hoá trong Vault, worker áp dụng sau ~1 phút.</p>
              <div className="av-ai-foot-actions">
                <button type="button" className="ap-btn is-secondary" onClick={close}>Huỷ</button>
                <SubmitButton className="ap-btn">Lưu cấu hình</SubmitButton>
              </div>
            </div>
          </fieldset>
        </form>
      )}
    </AdminDialog>
  );
}
