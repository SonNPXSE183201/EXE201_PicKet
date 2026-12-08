"use server";
import { parseAiBudgetForm, parseAiSettingsForm, parseAiSpendCapForm } from "./ai-settings-form";
import { redirect } from "next/navigation";
import { parseForecastSettingsForm } from "./forecast-settings-form";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { revalidatePath } from "next/cache";
import { requireApiSession } from "@/core/auth/require-api-session";
import { minSupportedRisk } from "./release-min-guard";
export async function saveUserPermission(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  const userId = String(form.get("userId") ?? "");
  const path = `/admin/permissions?userId=${encodeURIComponent(userId)}`;
  try {
    const expiry = String(form.get("expiresAt") ?? "");
    await api.updatePermission(accessToken, {
      userId,
      permission: String(form.get("permission")),
      allowed: form.get("allowed") === "true",
      expiresAt: expiry ? new Date(`${expiry}+07:00`).toISOString() : null,
      revision: Number(form.get("revision")),
      reason: String(form.get("reason")),
    });
  } catch {
    redirect(`${path}&error=save`);
  }
  revalidatePath("/admin", "layout");
  redirect(`${path}&saved=1`);
}
export async function savePermissionGroup(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  const userId = String(form.get("userId") ?? "");
  const path = `/admin/permissions?userId=${encodeURIComponent(userId)}`;
  try {
    const action = String(form.get("action"));
    const body: Record<string, unknown> = { action };
    if (form.get("id")) body.id = String(form.get("id"));
    if (action === "save") {
      body.name = String(form.get("name"));
      body.revision = Number(form.get("revision"));
      body.permissions = form.getAll("permissions").map(String);
    } else {
      body.userId = userId;
      body.enabled = form.get("enabled") === "true";
      const expiry = String(form.get("expiresAt") ?? "");
      body.expiresAt = expiry
        ? new Date(`${expiry}+07:00`).toISOString()
        : null;
    }
    await api.updatePermissionGroup(
      accessToken,
      body,
      String(form.get("reason")),
    );
  } catch {
    redirect(`${path}&error=save`);
  }
  revalidatePath("/admin", "layout");
  redirect(`${path}&saved=1`);
}
export async function adjustRevenue(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  const ledgerId = Number(form.get("ledgerId"));
  const path = `/admin/revenue?id=${ledgerId}`;
  try {
    await api.adminRevenueAdjust(accessToken, {
      ledgerId,
      amountVnd: Number(form.get("amountVnd")),
      kind: form.get("kind") === "adjustment" ? "adjustment" : "refund",
      reason: String(form.get("reason") ?? ""),
      externalRef: String(form.get("externalRef") ?? "") || undefined,
    });
  } catch {
    redirect(`${path}&error=adjust`);
  }
  revalidatePath("/admin", "layout");
  redirect(`${path}&saved=1`);
}
const vnInput = (value: FormDataEntryValue | null) => {
  const text = String(value ?? "");
  return text ? new Date(`${text}:00+07:00`).toISOString() : null;
};
export async function savePromotionAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  const id = String(form.get("id") ?? "");
  const max = String(form.get("maxRedemptions") ?? "");
  try {
    await api.savePromotion(
      accessToken,
      {
        ...(id ? { id, revision: Number(form.get("revision")) } : {}),
        name: String(form.get("name") ?? ""),
        description: String(form.get("description") ?? ""),
        code: String(form.get("code") ?? "").trim().toUpperCase(),
        discountPercent: Number(form.get("discountPercent")),
        skus: form.getAll("skus").map(String),
        channels: form.getAll("channels").map(String),
        startsAt: vnInput(form.get("startsAt")),
        endsAt: vnInput(form.get("endsAt")),
        maxRedemptions: max ? Number(max) : null,
        perUserLimit: Number(form.get("perUserLimit") || 1),
        enabled: form.get("enabled") === "true",
        priority: Number(form.get("priority") || 0),
        playOfferId: String(form.get("playOfferId") ?? ""),
      },
      String(form.get("reason") ?? ""),
    );
  } catch {
    redirect(`/admin/promotions?${id ? `edit=${id}&` : ""}error=save`);
  }
  revalidatePath("/admin", "layout");
  redirect("/admin/promotions?saved=1");
}
export async function saveAnnouncementAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  const id = String(form.get("id") ?? "");
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const int = (key: string) => (text(key) ? Number(text(key)) : null);
  try {
    await api.saveAnnouncement(
      accessToken,
      {
        ...(id ? { id, revision: Number(form.get("revision")) } : {}),
        kind: text("kind"),
        severity: text("severity"),
        titleVi: text("titleVi"),
        bodyVi: text("bodyVi"),
        titleEn: text("titleEn"),
        bodyEn: text("bodyEn"),
        ctaLabelVi: text("ctaLabelVi"),
        ctaLabelEn: text("ctaLabelEn"),
        ctaRoute: text("ctaRoute"),
        ctaUrl: text("ctaUrl"),
        promotionId: text("promotionId"),
        incidentId: text("incidentId"),
        channels: form.getAll("channels").map(String),
        tiers: form.getAll("tiers").map(String),
        minVersionCode: int("minVersionCode"),
        maxVersionCode: int("maxVersionCode"),
        startsAt: vnInput(form.get("startsAt")),
        endsAt: vnInput(form.get("endsAt")),
        blocking: form.get("blocking") === "true",
        notify: form.get("notify") === "true",
        pinned: form.get("pinned") === "true",
        status: text("status"),
      },
      text("reason"),
    );
  } catch {
    redirect(`/admin/announcements?${id ? `edit=${id}&` : ""}error=save`);
  }
  revalidatePath("/", "layout");
  redirect("/admin/announcements?saved=1");
}
export async function saveReleaseAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  const id = String(form.get("id") ?? "");
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const int = (key: string) => (text(key) ? Number(text(key)) : null);
  // Failed saves reopen the same modal: `edit=<id>` for a row, `new=1` for a new APKPure record.
  const back = (extra: string) => `/admin/releases?${id ? `edit=${id}&` : "new=1&"}${extra}`;
  try {
    const minSupported = int("minSupportedCode");
    const versionCode = int("versionCode");
    if (minSupported !== null && (!Number.isInteger(minSupported) || minSupported < 1 || (versionCode !== null && minSupported > versionCode))) {
      redirect(back("error=min"));
    }
    const data = await api.adminReleases<{ releases: { id: string; channel: string; version_code: number; status: string; min_supported_code: number | null }[] }>(accessToken);
    const channel = id ? data.releases.find((r) => r.id === id)?.channel : text("channel");
    const unchanged = id && data.releases.find((r) => r.id === id)?.min_supported_code === minSupported;
    const risk = channel && !unchanged ? minSupportedRisk(channel, minSupported, data.releases) : "none";
    if (risk !== "none" && form.get("confirmMinSupported") !== "yes") redirect(back(`error=confirm-${risk}`));
    await api.saveRelease(
      accessToken,
      {
        ...(id ? { id, revision: Number(form.get("revision")) } : { channel: text("channel") }),
        versionName: text("versionName"),
        versionCode: int("versionCode"),
        ...(form.has("status") ? { status: text("status") } : {}),
        sha256: text("sha256").toLowerCase(),
        bytes: int("bytes"),
        filename: text("filename"),
        abi: text("abi"),
        minSdk: int("minSdk"),
        minSupportedCode: int("minSupportedCode"),
        notesVi: text("notesVi"),
        notesEn: text("notesEn"),
      },
      text("reason"),
    );
  } catch (error) {
    if (isRedirectError(error)) throw error;
    redirect(back("error=save"));
  }
  revalidatePath("/admin", "layout");
  redirect("/admin/releases?saved=1");
}

export async function savePlanLimitAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  const plan = String(form.get("plan") ?? "");
  try {
    if (!["free", "plus", "pro"].includes(plan)) throw new Error("plan");
    const limit = Number(form.get("limit"));
    if (!Number.isInteger(limit) || limit < 0 || limit > 10000) throw new Error("limit");
    await api.savePlanLimit(accessToken, {
      plan: plan as "free" | "plus" | "pro",
      limit,
      revision: Number(form.get("revision")),
      reason: String(form.get("reason") ?? ""),
    });
  } catch {
    redirect("/admin/billing?limitError=1");
  }
  revalidatePath("/admin", "layout");
  redirect("/admin/billing?limitSaved=1");
}

/** Sign-up verification channels (Email OTP / SMS OTP via Firebase). */
export async function saveVerificationSettingsAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  let outcome = "verificationSaved=1";
  try {
    const emailEnabled = form.get("emailEnabled") === "on";
    const smsEnabled = form.get("smsEnabled") === "on";
    if (!emailEnabled && !smsEnabled) throw new Error("channel");
    const smsDailyLimit = Number(form.get("smsDailyLimit"));
    if (!Number.isInteger(smsDailyLimit) || smsDailyLimit < 0 || smsDailyLimit > 100_000) throw new Error("limit");
    const reason = String(form.get("reason") ?? "").trim();
    if (reason.length < 5 || reason.length > 500) throw new Error("reason");
    await api.saveVerificationSettings(accessToken, {
      emailEnabled,
      smsEnabled,
      smsDailyLimit,
      revision: Number(form.get("revision")),
      reason,
    });
  } catch (error) {
    outcome = (error as { status?: unknown })?.status === 409 ? "verificationError=stale" : "verificationError=1";
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/settings?${outcome}`);
}

/** Gemini key rotation and model choice ("Khoá & model AI"). The key is never echoed back. */
export async function saveAiSettingsAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  let outcome = "aiSaved=1";
  try {
    await api.saveAiSettings(accessToken, parseAiSettingsForm(form));
  } catch (error) {
    const status = (error as { status?: unknown })?.status;
    const field = error instanceof Error && ["model", "key", "revision", "reason"].includes(error.message) ? error.message : "1";
    outcome = status === 409 ? "aiError=stale" : status === 422 ? "aiError=rejected" : status === 503 ? "aiError=unavailable" : status === 403 ? "aiError=forbidden" : `aiError=${field}`;
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/ai?${outcome}`);
}

export async function saveAiBudgetAction(form: FormData) {
  const { api, accessToken, mfaVerified } = await requireApiSession("admin");
  if (!mfaVerified) redirect("/admin/ai?budgetError=forbidden");
  let outcome = "budgetSaved=1";
  try {
    await api.saveAiBudget(accessToken, parseAiBudgetForm(form));
  } catch (error) {
    const status = (error as { status?: unknown })?.status;
    const field = error instanceof Error && ["budget", "reason", "revision"].includes(error.message) ? error.message : "1";
    const code = status === 409 ? "stale" : status === 403 ? "forbidden" : status === 400 ? "unchanged" : field;
    outcome = `budgetError=${code}`;
  }
  revalidatePath("/admin/ai");
  redirect(`/admin/ai?${outcome}`);
}

export async function saveAiSpendCapAction(form: FormData) {
  const { api, accessToken, mfaVerified } = await requireApiSession("admin");
  if (!mfaVerified) redirect("/admin/ai?capError=forbidden");
  let outcome = "capSaved=1";
  try {
    await api.saveAiSpendCap(accessToken, parseAiSpendCapForm(form));
  } catch (error) {
    const status = (error as { status?: unknown })?.status;
    const field = error instanceof Error && ["cap", "reason", "revision"].includes(error.message) ? error.message : "1";
    const code = status === 409 ? "stale" : status === 403 ? "forbidden" : status === 400 ? "unchanged" : field;
    outcome = `capError=${code}`;
  }
  revalidatePath("/admin/ai");
  redirect(`/admin/ai?${outcome}`);
}

export async function saveForecastSettingsAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  let outcome = "forecastSaved=1";
  try {
    const body = parseForecastSettingsForm(form);
    await api.saveForecastSettings(accessToken, body);
  } catch (error) {
    const validation = error instanceof Error && ["history", "lookback", "access", "plans", "reason", "revision"].includes(error.message) ? error.message : "1";
    outcome = (error as { status?: unknown })?.status === 409 ? "forecastError=stale" : `forecastError=${validation}`;
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/settings?${outcome}`);
}
