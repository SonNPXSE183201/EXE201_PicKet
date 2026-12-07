"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { createClient } from "@/core/supabase/client";
import { ocrSuggestion } from "@/core/finance/ocr-suggestion";
import { parseReceiptText, type ReceiptDraft } from "@/core/finance/receipt-parser";
import {
  Badge,
  Button,
  Checkbox,
  Field,
  Notice,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { FormattedMoneyField } from "../transactions/formatted-money-field";
import {
  readCaptureReceipt,
  submitReceipt,
} from "./capture-actions";
import { captureSavedHref } from "./capture-helpers";

import { aiErrorMessage, aiResultToDraft, needsAiReading } from "./capture-ai";

async function readInBrowser(blob: Blob) {
  const { TextDetector } = window as Window & {
    TextDetector?: new () => { detect(image: ImageBitmap): Promise<{ rawValue: string }[]> };
  };
  if (!TextDetector) return parseReceiptText("");
  const bitmap = await createImageBitmap(blob);
  try {
    const lines = await new TextDetector().detect(bitmap);
    return parseReceiptText(lines.map(line => line.rawValue).join("\n"));
  } finally {
    bitmap.close();
  }
}

const actionImageLimit = 950_000;

async function prepareImage(file: File, rotation = 0) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    !file.size ||
    file.size > 10 * 1024 * 1024
  )
    throw Error("Chọn ảnh JPG, PNG hoặc WebP tối đa 10 MB.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale),
    height = Math.round(bitmap.height * scale),
    canvas = document.createElement("canvas");
  const swap = rotation % 180 !== 0;
  canvas.width = swap ? height : width;
  canvas.height = swap ? width : height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw Error("Trình duyệt không xử lý được ảnh.");
  }
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(bitmap, -width / 2, -height / 2, width, height);
  bitmap.close();
  const encode = (quality: number) => new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error("Không đọc được ảnh."))),
      "image/jpeg",
      quality,
    ),
  );
  const blob = await encode(0.9);
  // Send binary through the default 1 MiB Server Action transport; base64 is
  // produced on the server. Keep the higher-quality JPEG for the receipt.
  let aiBlob = blob;
  for (const quality of [0.78, 0.6, 0.42, 0.25]) {
    if (aiBlob.size <= actionImageLimit) break;
    aiBlob = await encode(quality);
  }
  const sha256 = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  return { blob, aiBlob, sha256 };
}
export function CaptureForm({
  owner,
  initialDate,
  initialQuota,
}: {
  owner: string;
  initialDate: string;
  initialQuota: { remaining: number; limit: number } | null;
}) {
  const router = useRouter(),
    source = useRef<File | null>(null),
    rotation = useRef(0),
    identity = useRef(crypto.randomUUID());
  const [image, setImage] = useState<{ blob: Blob; sha256: string } | null>(
      null,
    ),
    [preview, setPreview] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [consent, setConsent] = useState(false),
    [merchant, setMerchant] = useState(""),
    [amount, setAmount] = useState(""),
    [date, setDate] = useState(initialDate),
    [quota, setQuota] = useState(initialQuota),
    [lineItems, setLineItems] = useState<ReceiptDraft["lineItems"]>([]),
    [provider, setProvider] = useState<"manual" | "gemini">("manual"),
    [currencyWarning, setCurrencyWarning] = useState<string | null>(null);
  const uploaded = useRef<string | null>(null),
    pending = useRef<{ blob: Blob; local: ReceiptDraft } | null>(null),
    edited = useRef({ merchant: false, amount: false, date: false }),
    previewUrl = useRef("");
  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );
  function updateImage(value: { blob: Blob; sha256: string }) {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = URL.createObjectURL(value.blob);
    setPreview(previewUrl.current);
    setImage(value);
  }
  async function readPending() {
    const request = pending.current;
    if (!request || !quota) return;
    pending.current = null;
    if (request.blob.size > actionImageLimit) {
      setMessage("Ảnh quá lớn để đọc nâng cao. Hãy kiểm tra thông tin bên dưới.");
      return;
    }
    setMessage("Đang đọc hóa đơn…");
    try {
      const outcome = await readCaptureReceipt(identity.current, request.blob);
      if (!outcome.ok) {
        if (outcome.code === "OCR_PLAN_REQUIRED") setQuota(null);
        if (outcome.code === "OCR_QUOTA_EXCEEDED") setQuota({ ...quota, remaining: 0 });
        setMessage(aiErrorMessage(outcome.code) ?? "");
        return;
      }
      const { result, quota: updatedQuota } = outcome.response;
      setQuota(updatedQuota);
      if (!result.isPurchaseDocument) {
        setMessage("Ảnh không giống hóa đơn mua hàng (không trừ lượt). Hãy kiểm tra lại.");
        return;
      }
      const ai = aiResultToDraft(result);
      const fields = ocrSuggestion({
        merchant: ai.merchant ?? request.local.merchant,
        amount: ai.amount ?? request.local.amount,
        date: ai.date ?? request.local.date,
      });
      if (!edited.current.merchant) setMerchant(fields.merchant ?? "");
      if (!edited.current.amount) setAmount(fields.amount ?? "");
      if (!edited.current.date) setDate(fields.date ?? initialDate);
      setLineItems(ai.lineItems.length ? ai.lineItems : request.local.lineItems);
      setCurrencyWarning(ai.currencyWarning);
      setProvider("gemini");
      setMessage(ai.reviewReason ?? "Nhận diện xong. Hãy đối chiếu với ảnh trước khi lưu.");
    } catch {
      setMessage(aiErrorMessage(null) ?? "");
    }
  }
  async function select(file: File | undefined, angle = 0) {
    if (!file || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const prepared = await prepareImage(file, angle);
      const local = await readInBrowser(prepared.blob).catch(() => parseReceiptText(""));
      const fields = ocrSuggestion(local);
      source.current = file;
      rotation.current = angle;
      identity.current = crypto.randomUUID();
      uploaded.current = null;
      edited.current = { merchant: false, amount: false, date: false };
      updateImage(prepared);
      setMerchant(fields.merchant ?? "");
      setAmount(fields.amount ?? "");
      setDate(fields.date ?? initialDate);
      setLineItems(local.lineItems);
      setProvider("manual");
      setCurrencyWarning(null);
      pending.current = needsAiReading(local) ? { blob: prepared.aiBlob, local } : null;
      if (consent) await readPending();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Không đọc được ảnh.");
    } finally {
      setBusy(false);
    }
  }
  async function changeConsent(checked: boolean) {
    setConsent(checked);
    if (!checked || !pending.current || !quota) return;
    setBusy(true);
    try {
      await readPending();
    } finally {
      setBusy(false);
    }
  }
  async function upload() {
    if (!image || !consent)
      throw Error("Hãy chọn ảnh và đồng ý tải ảnh lên cloud.");
    if (uploaded.current) return uploaded.current;
    const path = owner + "/receipts/" + identity.current + ".jpg",
      storage = createClient().storage.from("picket-media");
    const result = await storage.upload(path, image.blob, {
      contentType: "image/jpeg",
      upsert: false,
    });
    if (result.error) {
      const existing = await storage.download(path);
      if (existing.error || !existing.data)
        throw Error("Không tải được ảnh. Kiểm tra mạng rồi thử lại.");
      const digest = Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            await existing.data.arrayBuffer(),
          ),
        ),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      if (digest !== image.sha256)
        throw Error("Không xác minh được ảnh đã tải.");
    }
    uploaded.current = path;
    return path;
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || currencyWarning) return;
    setBusy(true);
    setMessage("Đang lưu hóa đơn…");
    try {
      const path = await upload();
      const result = await submitReceipt(
        {
          storagePath: path,
          imageSha256: image!.sha256,
          merchant,
          detectedTotal: Number(amount),
          purchasedAt: date + "T12:00:00.000Z",
          currencyCode: "VND",
          ocrProvider: provider,
          lineItems,
          reviewRequired: true,
        },
      );
      router.push(captureSavedHref(result.id, result.duplicate));
      router.refresh();
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : "Không lưu được hóa đơn. Hãy thử lại, giữ nguyên ảnh để kiểm tra trùng.",
      );
      setBusy(false);
    }
  }
  return (
    <section className="capture-workflow">
      <PaperCard className="capture-image-card">
        <p className="capture-step">01 · Chọn ảnh</p>
        <SectionHeading title="Ảnh hóa đơn" />
        {!preview ? (
          <div className="capture-empty">
            <span aria-hidden="true">▧</span>
            <strong>Giữ lại hóa đơn của bạn</strong>
            <p>Chụp rõ toàn bộ hóa đơn hoặc chọn ảnh có sẵn.</p>
          </div>
        ) : (
          <div className="capture-preview-wrap">
            <Image
              unoptimized
              width={1080}
              height={1440}
              className="capture-preview"
              src={preview}
              alt="Ảnh hóa đơn đang kiểm tra"
            />
          </div>
        )}
        <div className="capture-picker">
          <label className="uk-button uk-button-secondary">
            Chụp ảnh
            <input
              className="capture-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              disabled={busy}
              onChange={(event) => void select(event.target.files?.[0])}
              aria-label="Chụp ảnh hóa đơn"
            />
          </label>
          <label className="uk-button uk-button-secondary">
            Chọn từ thư viện
            <input
              className="capture-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(event) => void select(event.target.files?.[0])}
              aria-label="Chọn ảnh hóa đơn từ thư viện"
            />
          </label>
          {preview ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => void select(source.current ?? undefined, (rotation.current + 90) % 360)}
              disabled={busy}
            >
              Xoay ảnh 90°
            </Button>
          ) : null}
        </div>
        <p className="capture-hint">
          JPG, PNG hoặc WebP · tối đa 10 MB. Camera tùy thuộc quyền và khả năng
          của trình duyệt.
        </p>
        <fieldset className="capture-consent-fieldset" disabled={busy}>
          <Checkbox
            id="capture-consent"
            label={quota
              ? "Tôi đồng ý tải ảnh lên vùng lưu trữ riêng và gửi ảnh cho Gemini khi trình duyệt đọc thiếu thông tin."
              : "Tôi đồng ý tải ảnh lên vùng lưu trữ riêng của tài khoản."}
            checked={consent}
            onChange={(event) => void changeConsent(event.currentTarget.checked)}
          />
        </fieldset>
        {quota && <p className="capture-hint">Đọc nâng cao còn {quota.remaining}/{quota.limit} lượt tháng này.</p>}
      </PaperCard>

      <PaperCard className="capture-form-card">
        <p className="capture-step">02 · Xem lại thông tin</p>
        <SectionHeading title="Kiểm tra rồi lưu" />
        {message ? (
          <Notice
            tone={
              message.startsWith("Nhận diện xong")
                ? "success"
                : message.startsWith("Đang")
                  ? "neutral"
                  : "danger"
            }
          >
            {message}
          </Notice>
        ) : null}
        <form className="capture-review-form" onSubmit={save}>
          <Field id="capture-merchant" label="Cửa hàng">
            <input
              value={merchant}
              disabled={busy}
              onChange={(event) => { edited.current.merchant = true; setMerchant(event.currentTarget.value); }}
              maxLength={160}
              required
            />
          </Field>
          <FormattedMoneyField
            id="capture-amount"
            label="Tổng tiền"
            name="detectedTotal"
            value={amount}
            onValueChange={(value) => { edited.current.amount = true; setAmount(value); }}
            required
            min={1}
            max={9000000000000}
            helper="VND"
          />
          <Field id="capture-date" label="Ngày mua">
            <input
              type="date"
              value={date}
              disabled={busy}
              onChange={(event) => { edited.current.date = true; setDate(event.currentTarget.value); }}
              required
            />
          </Field>
          {currencyWarning && <Notice tone="danger">{currencyWarning}</Notice>}
          {lineItems.length > 0 && (
            <section aria-label="Sản phẩm trên hóa đơn">
              <h3>Sản phẩm trên hóa đơn</h3>
              <ul>{lineItems.map((item, index) => (
                <li key={index}>{item.name} · {item.quantity} × {item.unitPrice.toLocaleString("vi-VN")} · Thành tiền {item.total.toLocaleString("vi-VN")}</li>
              ))}</ul>
            </section>
          )}
          <p className="capture-form-note">
            Chưa tạo giao dịch tự động. Sau khi lưu, bạn có thể sửa từng sản
            phẩm trên trang hóa đơn.
          </p>
          <div className="capture-save-row">
            <Badge status="neutral">Ảnh chỉ lưu trong tài khoản của bạn</Badge>
            <Button
              type="submit"
              disabled={!image || !consent || busy || !!currencyWarning}
              icon="check"
            >
              {busy ? "Đang xử lý…" : "Lưu hóa đơn"}
            </Button>
          </div>
        </form>
      </PaperCard>
    </section>
  );
}
