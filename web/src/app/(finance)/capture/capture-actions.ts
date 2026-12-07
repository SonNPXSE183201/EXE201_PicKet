"use server";
import { revalidatePath } from "next/cache";
import { requireApiSession } from "@/core/auth/require-api-session";
import type { CreateReceiptRecordRequest } from "@picket/domain";
import { ApiError } from "@picket/api-client";
function ownedPath(path: string, owner: string) {
  if (
    !new RegExp("^" + owner + "/receipts/[a-f0-9-]{36}\\.jpg$", "i").test(
      path,
    )
  )
    throw Error("Ảnh không thuộc tài khoản hiện tại.");
}
export async function submitReceipt(
  input: CreateReceiptRecordRequest,
) {
  const { api, accessToken, claims } = await requireApiSession();
  ownedPath(input.storagePath, String(claims.sub));
  if (
    !input.imageSha256 ||
    !/^[a-f0-9]{64}$/.test(input.imageSha256) ||
    !input.merchant?.trim() ||
    input.merchant.length > 160 ||
    !Number.isSafeInteger(input.detectedTotal) ||
    input.detectedTotal! < 1 ||
    input.detectedTotal! > 9e12 ||
    !input.purchasedAt ||
    Number.isNaN(Date.parse(input.purchasedAt))
  )
    throw Error("Hãy kiểm tra cửa hàng, ngày mua và tổng tiền.");
  const duplicates = await api.findDuplicateReceipts(accessToken, {
    imageSha256: input.imageSha256,
  });
  const existing = duplicates.duplicates.find(
    (d) => d.matchType === "exact_hash",
  );
  if (existing) return { id: existing.id, duplicate: true };
  const { receipt } = await api.createReceipt(accessToken, {
    ...input,
    currencyCode: "VND",
    ocrProvider: input.ocrProvider === "gemini" ? "gemini" : "manual",
    reviewRequired: true,
    lineItems: input.lineItems?.slice(0, 100) ?? [],
    rawText: null,
  });
  revalidatePath("/receipts");
  revalidatePath("/dashboard");
  return { id: receipt.id, duplicate: false };
}
export async function readCaptureReceipt(idempotencyKey: string, image: Blob) {
  const { api, accessToken } = await requireApiSession();
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(idempotencyKey) ||
      !(image instanceof Blob) || image.type !== "image/jpeg" ||
      image.size < 1000 || image.size > 2_500_000) {
    return { ok: false, code: "INVALID_OCR_REQUEST" } as const;
  }
  try {
    const response = await api.readReceiptWithAi(accessToken, {
      idempotencyKey,
      mimeType: "image/jpeg",
      imageBase64: Buffer.from(await image.arrayBuffer()).toString("base64"),
    }, AbortSignal.timeout(30_000));
    return { ok: true, response } as const;
  } catch (error) {
    return { ok: false, code: error instanceof ApiError ? error.message : null } as const;
  }
}
