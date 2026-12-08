/** Database permission for the "Khoá & model AI" settings card. */
export const AI_KEYS_PERMISSION = "ai.keys.manage";

export function canManageAiKeys(role: string | null, permissions?: readonly string[]) {
  return permissions ? permissions.includes(AI_KEYS_PERMISSION) : role === "owner";
}

/** Any Gemini model id (same check as the API and ai_provider_settings_save).
 * The list itself comes live from Google; prices change, so the card links to Google's page. */
export const AI_MODEL_PATTERN = /^gemini-[a-z0-9][a-z0-9.-]{2,60}$/;
export const AI_PRICING_URL = "https://ai.google.dev/gemini-api/docs/pricing";

/** A model the stored key can call now, with Google's paid price per 1M tokens when published. */
export type AiModelOption = { id: string; displayName: string; inputPerMillion?: number; outputPerMillion?: number; priceNote?: string };

const usd = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export function aiModelPrice(model: AiModelOption) {
  if (typeof model.inputPerMillion !== "number" || typeof model.outputPerMillion !== "number") return "Chưa có giá trên trang Google";
  return `$${usd.format(model.inputPerMillion)} vào · $${usd.format(model.outputPerMillion)} ra / 1M token`;
}

/** Compact form for the model grid; the dialog says once that it is input / output per 1M tokens. */
export function aiModelPriceShort(model: AiModelOption) {
  if (typeof model.inputPerMillion !== "number" || typeof model.outputPerMillion !== "number") return "Chưa có giá";
  return `$${usd.format(model.inputPerMillion)} / $${usd.format(model.outputPerMillion)}`;
}

/** Google's current list; the saved model stays selectable even if Google stopped listing it. */
export function aiModelOptions(live: readonly AiModelOption[] | undefined, current: string): AiModelOption[] {
  if (!live?.length) return [];
  return live.some((m) => m.id === current) ? [...live] : [{ id: current, displayName: current }, ...live];
}

export type AiSettingsBody = { model: string; key?: string; revision: number; reason: string };

/** Reads the admin form; throws with a short code when a field is invalid. An empty key keeps the stored one. */
export function parseAiSettingsForm(form: { get(name: string): unknown }): AiSettingsBody {
  const model = String(form.get("model") ?? "").trim();
  if (!AI_MODEL_PATTERN.test(model)) throw new Error("model");
  const key = String(form.get("key") ?? "").trim();
  if (key && !/^[A-Za-z0-9._-]{30,200}$/.test(key)) throw new Error("key");
  return { model, ...(key ? { key } : {}), ...readRevisionAndReason(form) };
}

function readRevisionAndReason(form: { get(name: string): unknown }) {
  const revision = Number(form.get("revision"));
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error("revision");
  const rawReason = form.get("reason");
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  if (reason.length < 5 || reason.length > 500) throw new Error("reason");
  return { revision, reason };
}

/** Keeps only digits and one decimal separator (dot or comma) with at most two decimals. */
export function sanitizeBudgetInput(raw: string) {
  const cleaned = raw.replace(/[^\d.,]/g, "");
  const separator = cleaned.search(/[.,]/);
  if (separator < 0) return cleaned.slice(0, 6);
  const whole = cleaned.slice(0, separator).slice(0, 6);
  const fraction = cleaned.slice(separator + 1).replace(/[.,]/g, "").slice(0, 2);
  return `${whole}${cleaned[separator]}${fraction}`;
}

/** Keeps whole VND only: digits, with dots or spaces as thousands separators dropped. */
export function sanitizeVndInput(raw: string) {
  return raw.replace(/\D/g, "").replace(/^0+/, "").slice(0, 10);
}

export function parseAiSpendCapForm(form: { get(name: string): unknown }) {
  const raw = form.get("spendCapVnd");
  if (typeof raw !== "string") throw new Error("cap");
  const amount = raw.replace(/[.\s]/g, "");
  if (amount !== "" && !/^[1-9]\d{0,9}$/.test(amount)) throw new Error("cap");
  const spendCapVnd = amount === "" ? null : Number(amount);
  if (spendCapVnd !== null && spendCapVnd > 1_000_000_000) throw new Error("cap");
  return { spendCapVnd, ...readRevisionAndReason(form) };
}

const vndFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

export function formatVnd(amount: number) {
  return `${vndFormat.format(amount)} ₫`;
}

export function parseAiBudgetForm(form: { get(name: string): unknown }) {
  const raw = form.get("budgetUsd");
  if (typeof raw !== "string") throw new Error("budget");
  const amount = raw.trim();
  // Vietnamese keyboards type a comma; zero, negatives and letters are rejected (empty turns it off).
  if (amount !== "" && !/^\d{1,6}(?:[.,]\d{1,2})?$/.test(amount)) throw new Error("budget");
  const budgetUsd = amount === "" ? null : Number(amount.replace(",", "."));
  if (budgetUsd !== null && (budgetUsd <= 0 || budgetUsd > 100000)) throw new Error("budget");
  return { budgetUsd, ...readRevisionAndReason(form) };
}

const costFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 });

export function formatAiUsd(amount: number) {
  if (amount > 0 && amount < 0.0001) return "< $0,0001";
  return `$${costFormat.format(amount)}`;
}

/** One-line summary of a history snapshot; never shows more than the last four characters. */
export function aiSettingsSummary(value: Record<string, unknown>) {
  if (value.spendCapVnd === null) return "Xoá giới hạn chi phí Google";
  if (typeof value.spendCapVnd === "number") return `Giới hạn Google ${formatVnd(value.spendCapVnd)}/tháng`;
  if (value.budgetUsd === null) return "Không đặt ngân sách";
  if (typeof value.budgetUsd === "number") return `Ngân sách ${formatAiUsd(value.budgetUsd)}/tháng`;
  const model = typeof value.model === "string" ? value.model : "—";
  const hint = typeof value.keyHint === "string" ? `khoá …${value.keyHint}` : "chưa có khoá";
  return `${model} · ${hint}${value.keyRotated === true ? " (đã xoay)" : ""}`;
}

const tokenFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/** Token counts for cards: 950, 4,7k, 1,2 tr. */
export function formatTokens(count: number) {
  if (count >= 1_000_000) return `${tokenFormat.format(count / 1_000_000)} tr`;
  if (count >= 1_000) return `${tokenFormat.format(count / 1_000)}k`;
  return tokenFormat.format(count);
}
