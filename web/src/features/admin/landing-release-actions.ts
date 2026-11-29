"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireApiSession } from "@/core/auth/require-api-session";
import { LANDING_APK_MAX_BYTES, LANDING_NOTES_MAX } from "./landing-release";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Step 1 of an upload: create the record and get one signed upload URL per part (the token stays on the server). */
export async function createLandingUploadAction(input: { bytes: number; notes: string }): Promise<{ id: string; partBytes: number; parts: { index: number; uploadUrl: string }[] } | { error: string }> {
  const { api, accessToken } = await requireApiSession("admin");
  if (!Number.isInteger(input.bytes) || input.bytes < 1 || input.bytes > LANDING_APK_MAX_BYTES) return { error: "APK vượt quá 150 MB hoặc rỗng." };
  const notes = String(input.notes ?? "").trim();
  if (notes.length > LANDING_NOTES_MAX) return { error: "Ghi chú quá dài." };
  try {
    const created = await api.createLandingUpload(accessToken, { bytes: input.bytes, notes });
    return { id: created.id, partBytes: created.partBytes, parts: created.parts.map((p) => ({ index: p.index, uploadUrl: p.uploadUrl })) };
  } catch (error) {
    const status = (error as { status?: unknown })?.status;
    return { error: status === 429 ? "Đã đạt giới hạn tải lên trong ngày." : "Chưa tạo được lượt tải lên. Kiểm tra quyền và MFA." };
  }
}

/** Step 3: the browser finished the upload; queue the worker verification. */
export async function submitLandingUploadAction(id: string): Promise<{ ok: true } | { error: string }> {
  const { api, accessToken } = await requireApiSession("admin");
  if (!UUID.test(id)) return { error: "Mã tải lên không hợp lệ." };
  try {
    await api.landingReleaseAction(accessToken, "submit", id);
  } catch {
    return { error: "Máy chủ chưa nhận đủ các phần của tệp. Hãy tải lên lại." };
  }
  revalidatePath("/admin/settings");
  return { ok: true };
}

/** "Phát hành" / "Khôi phục" buttons. */
export async function landingReleaseFormAction(form: FormData) {
  const { api, accessToken } = await requireApiSession("admin");
  const id = String(form.get("id") ?? "");
  const action = String(form.get("intent") ?? "");
  let outcome = `apkQueued=${action}`;
  if (!UUID.test(id) || (action !== "publish" && action !== "rollback")) outcome = "apkError=1";
  else {
    try {
      await api.landingReleaseAction(accessToken, action, id);
    } catch (error) {
      outcome = (error as { status?: unknown })?.status === 409 ? "apkError=state" : "apkError=1";
    }
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/settings?${outcome}`);
}
