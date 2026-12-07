"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireApiSession } from "@/core/auth/require-api-session";
import { parseBackupRunForm, parseBackupSettingsForm } from "./backup-settings-form";

const statusOf = (error: unknown) => (error as { status?: unknown })?.status;

export async function saveBackupSettingsAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  let outcome = "backupSaved=1";
  try {
    await api.saveBackupSettings(accessToken, parseBackupSettingsForm(form));
  } catch (error) {
    outcome = statusOf(error) === 409 ? "backupError=stale" : "backupError=1";
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/settings?${outcome}#backups`);
}

export async function requestBackupRunAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  let outcome = "backupQueued=1";
  try {
    await api.requestBackupRun(accessToken, parseBackupRunForm(form));
  } catch (error) {
    const status = statusOf(error);
    outcome = status === 409 ? "backupError=busy" : status === 429 ? "backupError=limit" : "backupError=1";
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/settings?${outcome}#backups`);
}
