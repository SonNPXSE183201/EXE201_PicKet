"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Button, Field, Notice } from "@/core/ui/kit";
import { SubmitButton } from "@/core/ui/submit-button";
import { createClient } from "@/core/supabase/client";

export function KeepsakePhotoFields({ owner, path: initialPath, isEdit, inputId }: { owner: string; path?: string | null; isEdit: boolean; inputId: string }) {
  const [path, setPath] = useState(initialPath ?? "");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "warning" | "danger">("success");

  useEffect(() => {
    let active = true;
    if (initialPath) {
      void createClient().storage.from("picket-media").createSignedUrl(initialPath, 300).then((result) => {
        if (active && result.data) setPreview(result.data.signedUrl);
      });
    }
    return () => { active = false; };
  }, [initialPath]);

  async function upload(file: File | undefined) {
    if (!file || !consent) return;
    setBusy(true);
    setMessage("Đang tải ảnh riêng tư…");
    setMessageTone("warning");
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 10 * 1024 * 1024) {
        throw Error("Chọn ảnh JPG, PNG hoặc WebP tối đa 10 MB.");
      }
      const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
      const value = `${owner}/keepsakes/${crypto.randomUUID()}.${extension}`;
      const storage = createClient().storage.from("picket-media");
      const result = await storage.upload(value, file, { contentType: file.type, upsert: false });
      if (result.error) throw Error("Không tải được ảnh. Kiểm tra mạng rồi chọn lại.");
      setPath(value);
      const signed = await storage.createSignedUrl(value, 300);
      setPreview(signed.data?.signedUrl ?? "");
      setMessage("Ảnh đã tải. Nhấn lưu bên dưới để gắn ảnh vào đồ dùng.");
      setMessageTone("success");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không tải được ảnh.");
      setMessageTone("danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ks-photo-fields">
      <input type="hidden" name="mediaPath" value={path} />
      {preview ? <Image unoptimized src={preview} alt="Ảnh đồ dùng" width={600} height={400} className="ks-photo ks-photo-preview" /> : null}
      <label className="ks-consent">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={busy} />
        <span>Đồng ý tải ảnh lên vùng lưu trữ riêng của tài khoản</span>
      </label>
      <Field id={inputId} label="Ảnh đồ dùng (không bắt buộc)" helper="JPG, PNG hoặc WebP · tối đa 10 MB.">
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!consent || busy} onChange={(event) => void upload(event.target.files?.[0])} />
      </Field>
      {path ? <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { setPath(""); setPreview(""); setMessage("Ảnh sẽ được gỡ khỏi đồ dùng khi bạn lưu."); setMessageTone("warning"); }}>Gỡ ảnh đính kèm</Button> : null}
      {message ? <Notice tone={messageTone}>{message}</Notice> : null}
      <SubmitButton className="uk-button uk-button-primary" disabled={busy} pendingLabel="Đang lưu đồ dùng…">{isEdit ? "Lưu thay đổi" : "Lưu đồ dùng"}</SubmitButton>
    </div>
  );
}
