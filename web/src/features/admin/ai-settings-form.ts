/** Database permission for the "Khoá & model AI" settings card. */
export const AI_KEYS_PERMISSION = "ai.keys.manage";

export function canManageAiKeys(role: string | null, permissions?: readonly string[]) {
  return permissions ? permissions.includes(AI_KEYS_PERMISSION) : role === "owner";
}

/** Same list as ai_provider_settings_save. Prices change, so the card links to Google's page instead of copying them. */
export const AI_MODELS = [
  { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite" },
] as const;
export const AI_PRICING_URL = "https://ai.google.dev/gemini-api/docs/pricing";
export type AiModel = (typeof AI_MODELS)[number]["id"];

export type AiSettingsBody = { model: AiModel; key?: string; revision: number; reason: string };

/** Reads the admin form; throws with a short code when a field is invalid. An empty key keeps the stored one. */
export function parseAiSettingsForm(form: { get(name: string): unknown }): AiSettingsBody {
  const model = String(form.get("model") ?? "");
  if (!AI_MODELS.some((m) => m.id === model)) throw new Error("model");
  const key = String(form.get("key") ?? "").trim();
  if (key && !/^[A-Za-z0-9._-]{30,200}$/.test(key)) throw new Error("key");
  const revision = Number(form.get("revision"));
  if (!Number.isInteger(revision) || revision < 1) throw new Error("revision");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 500) throw new Error("reason");
  return { model: model as AiModel, ...(key ? { key } : {}), revision, reason };
}

/** One-line summary of a history snapshot; never shows more than the last four characters. */
export function aiSettingsSummary(value: Record<string, unknown>) {
  const model = AI_MODELS.find((m) => m.id === value.model)?.label ?? String(value.model ?? "—");
  const hint = typeof value.keyHint === "string" ? `khoá …${value.keyHint}` : "chưa có khoá";
  return `${model} · ${hint}${value.keyRotated === true ? " (đã xoay)" : ""}`;
}
