"use client";

import { SubmitButton } from "@/core/ui/submit-button";
import { AI_PRICING_URL, aiModelOptions, aiModelPrice } from "../ai-settings-form";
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
      trigger={<><AdminIcon name="note" size={14} />Chỉnh sửa</>} triggerLabel="Chỉnh sửa khoá và model AI" triggerClassName="ap-btn is-secondary is-sm av-ai-edit">
      <form action={action} className="av-ai-form" autoComplete="off">
        <fieldset disabled={disabled}>
          <input type="hidden" name="revision" value={settings.revision} />
          {error && <p className="av-error" role="alert">{error}</p>}
          {disabled && <p className="av-error" role="alert">Cần xác thực MFA trước khi lưu thay đổi.</p>}
          <section className="av-ai-section" aria-labelledby="av-ai-model-title">
            <div className="av-ai-section-head">
              <h3 id="av-ai-model-title">Model</h3>
              <a className="av-ai-link" href={AI_PRICING_URL} target="_blank" rel="noreferrer">Bảng giá gốc của Google</a>
            </div>
            {options.length ? (
              <>
                <p className="av-ai-hint">{options.length} model khoá hiện tại gọi được. Giá USD mỗi 1M token (gói trả phí, Standard), lấy từ trang giá của Google.</p>
                <div className="av-ai-options" role="radiogroup" aria-labelledby="av-ai-model-title">
                  {options.map((m) => (
                    <label key={m.id} className="av-ai-option">
                      <input type="radio" name="model" value={m.id} defaultChecked={m.id === settings.model} required />
                      <span className="av-ai-option-name"><b>{m.displayName}</b><code>{m.id}</code></span>
                      <span className="av-ai-option-price">{aiModelPrice(m)}{m.priceNote && <small>{m.priceNote}</small>}</span>
                    </label>
                  ))}
                </div>
              </>
            ) : (
              <Field label="Mã model">
                <input name="model" defaultValue={settings.model} required spellCheck={false} pattern="gemini-[a-z0-9][a-z0-9.\-]{2,60}"
                  title="Mã model Gemini, ví dụ gemini-3.5-flash-lite" />
              </Field>
            )}
          </section>
          <section className="av-ai-section" aria-label="Khoá và lý do">
            <div className="av-ai-pair">
              <Field label={settings.hasKey ? `Khoá mới (đang dùng …${settings.keyHint})` : "Khoá Gemini API"}>
                <input name="key" type="password" autoComplete="new-password" spellCheck={false} maxLength={200}
                  pattern="[A-Za-z0-9._\-]{30,200}" required={!settings.hasKey} title="30–200 ký tự: chữ, số, dấu chấm, gạch dưới hoặc gạch ngang"
                  placeholder={settings.hasKey ? "Để trống nếu chỉ đổi model" : "Dán khoá từ Google AI Studio"} />
              </Field>
              <Field label="Lý do thay đổi"><input name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: xoay khoá định kỳ" /></Field>
            </div>
            <p className="av-ai-hint">Khoá được mã hoá trong Supabase Vault và không hiển thị lại. Trước khi lưu, API gọi thử model đã chọn bằng khoá; Google từ chối thì không lưu gì. Worker áp dụng trong khoảng 1 phút. Sau khi xoay, xoá khoá cũ trong Google AI Studio.</p>
          </section>
          <div className="av-ai-foot">
            <SubmitButton className="ap-btn av-ai-submit">Lưu cấu hình</SubmitButton>
          </div>
        </fieldset>
      </form>
    </AdminDialog>
  );
}
