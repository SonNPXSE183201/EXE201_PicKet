"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AdminDialog } from "./admin-dialog";
import { AdminIcon } from "../ui/admin-icon";
import { Field, Progress } from "../ui/paper";
import { LANDING_APK_PART_MIME, LANDING_NOTES_MAX, LANDING_PART_ATTEMPTS, formatMegabytes, planUploadParts, uploadedBytes, validateApkFile, validateNotes, type UploadPart } from "../landing-release";
import { createLandingUploadAction, submitLandingUploadAction } from "../landing-release-actions";

type Phase = { kind: "idle" } | { kind: "uploading"; sent: number; total: number; part: number; parts: number; attempt: number } | { kind: "submitting" } | { kind: "done" } | { kind: "error"; message: string };

/* PUT one part straight to its signed Storage URL so the large file never passes through Next.js
   or the API; XMLHttpRequest is used because fetch has no upload progress. Parts are 45 MiB
   slices (Supabase Free plan: 50 MB per object); the worker joins them before verifying. */
function putWithProgress(url: string, body: Blob, onProgress: (sent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", LANDING_APK_PART_MIME);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(String(xhr.status))));
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new Error("abort"));
    xhr.send(body);
  });
}

/* "Phát hành APK" button beside the "Lịch sử phát hành" heading: the upload form in a modal that
   cannot be closed mid-upload, and closes itself (list refreshed) once the upload is submitted. */
export function LandingUploadDialog({ disabled }: { disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <AdminDialog title="Phát hành APK lên landing" trigger={<><AdminIcon name="download" size={18} />Phát hành APK</>} triggerClassName="ap-btn"
      triggerLabel="Phát hành APK: chọn tệp APK và ghi chú" preventClose={busy} sheet>
      {(close) => (
        <>
          <p className="ap-card-note">Tải APK đã ký; máy chủ kiểm tra gói com.picket.mobile, chữ ký phát hành, versionCode lớn hơn bản đang phát hành, dung lượng và SHA-256 rồi mới cho Phát hành. Bản cũ được giữ để Khôi phục.</p>
          <LandingApkUpload disabled={disabled} onBusyChange={setBusy} onDone={close} />
        </>
      )}
    </AdminDialog>
  );
}

export function LandingApkUpload({ disabled, onDone, onBusyChange }: { disabled: boolean; onDone?: () => void; onBusyChange?: (busy: boolean) => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const busy = phase.kind === "uploading" || phase.kind === "submitting";
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  const fileError = file ? validateApkFile(file) : null;
  const notesError = validateNotes(notes);

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!file || fileError || notesError || busy) return;
    setPhase({ kind: "uploading", sent: 0, total: file.size, part: 0, parts: 0, attempt: 1 });
    const created = await createLandingUploadAction({ bytes: file.size, notes });
    if ("error" in created) return setPhase({ kind: "error", message: created.error });
    let parts: UploadPart[];
    try {
      parts = planUploadParts(file.size, created.partBytes, created.parts);
    } catch {
      return setPhase({ kind: "error", message: "Máy chủ trả về kế hoạch tải lên không hợp lệ. Thử lại sau." });
    }
    // Sequential parts; a failed part is retried before giving up.
    for (const part of parts) {
      let uploaded = false;
      for (let attempt = 1; attempt <= LANDING_PART_ATTEMPTS && !uploaded; attempt++) {
        const progress = (sent: number) => setPhase({ kind: "uploading", sent: uploadedBytes(parts, part.index, sent), total: file.size, part: part.index, parts: parts.length, attempt });
        progress(0);
        try {
          await putWithProgress(part.uploadUrl, file.slice(part.start, part.end), progress);
          uploaded = true;
        } catch {
          if (attempt === LANDING_PART_ATTEMPTS) {
            return setPhase({ kind: "error", message: `Phần ${part.index + 1}/${parts.length} tải lên thất bại sau ${LANDING_PART_ATTEMPTS} lần thử. Kiểm tra mạng rồi tải lại.` });
          }
        }
      }
    }
    setPhase({ kind: "submitting" });
    const submitted = await submitLandingUploadAction(created.id);
    if ("error" in submitted) return setPhase({ kind: "error", message: submitted.error });
    setPhase({ kind: "done" });
    setFile(null);
    setNotes("");
    if (input.current) input.current.value = "";
    router.refresh();
    onDone?.();
  }

  // Same form classes as the "Ghi nhận mới" card on this page (ap-form, Field, am-error, ap-btn).
  return (
    <form className="ap-form am-apk-form" onSubmit={upload} aria-label="Tải APK mới lên landing">
      <fieldset disabled={disabled || busy}>
        <Field label="Tệp APK (tối đa 150 MB)">
          <input ref={input} className="am-apk-file" type="file" accept=".apk,application/vnd.android.package-archive" required
            onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPhase({ kind: "idle" }); }} />
        </Field>
        {file && !fileError && <p className="ap-card-note am-apk-name">{file.name} · {formatMegabytes(file.size)}</p>}
        <Field label="Ghi chú phát hành (VI)">
          <textarea maxLength={LANDING_NOTES_MAX} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ví dụ: sửa lỗi gửi SMS, cải thiện quét hoá đơn" />
        </Field>
        {(fileError || notesError) && <p className="am-error" role="alert">{fileError ?? notesError}</p>}
        <div className="am-actions">
          <button className="ap-btn" type="submit" disabled={!file || !!fileError || !!notesError}>
            <AdminIcon name="download" size={18} />{busy ? "Đang tải lên…" : "Tải lên và kiểm tra (cần MFA)"}
          </button>
        </div>
      </fieldset>
      {phase.kind === "uploading" && (
        <div className="am-apk-progress" aria-live="polite">
          <Progress value={phase.sent} max={phase.total} />
          <p className="ap-card-note">Đã tải {formatMegabytes(phase.sent)} / {formatMegabytes(phase.total)}{phase.parts > 1 ? ` · phần ${phase.part + 1}/${phase.parts}` : ""}{phase.attempt > 1 ? ` · thử lại lần ${phase.attempt}` : ""}. Giữ trang này mở cho tới khi xong.</p>
        </div>
      )}
      {phase.kind === "submitting" && <p className="ap-card-note" role="status">Đang gửi yêu cầu kiểm tra…</p>}
      {phase.kind === "done" && <p className="am-message" role="status">Đã tải lên. Máy chủ sẽ kiểm tra chữ ký, gói và phiên bản trong vài phút; tải lại trang để xem kết quả.</p>}
      {phase.kind === "error" && <p className="am-error" role="alert">{phase.message}</p>}
    </form>
  );
}
