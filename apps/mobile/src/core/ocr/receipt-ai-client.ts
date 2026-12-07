import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { ApiError } from "@picket/api-client";

import { picketApi } from "@/core/api/client";
import { aiImageSize, type ReceiptAiQuota, type ReceiptAiResult } from "./receipt-ai";

/** Gemini reading is a Plus/Pro feature; it is skipped quietly when this build disables it. */
export const receiptAiEnabled = process.env.EXPO_PUBLIC_OCR_AI_ENABLED !== "false";

const consentKey = (userId: string) => `picket.ocr-ai-consent.${userId.replace(/[^A-Za-z0-9_-]/g, "_")}`;

export async function readAiConsent(userId: string): Promise<boolean | null> {
  const value = await SecureStore.getItemAsync(consentKey(userId)).catch(() => null);
  return value === "yes" ? true : value === "no" ? false : null;
}

export async function saveAiConsent(userId: string, allowed: boolean) {
  await SecureStore.setItemAsync(consentKey(userId), allowed ? "yes" : "no");
}

export type ReceiptAiOutcome =
  | { kind: "ok"; result: ReceiptAiResult; quota: ReceiptAiQuota }
  | { kind: "skipped"; reason: "plan" | "quota"; quota: ReceiptAiQuota | null }
  | { kind: "error"; code: string | null };

/** Remaining Gemini scans this month, or null when unknown (offline, old server). */
export async function receiptAiAllowance(accessToken: string, signal?: AbortSignal): Promise<ReceiptAiQuota | null> {
  if (!picketApi) return null;
  try {
    const entitlements = await picketApi.currentEntitlements(accessToken, signal);
    if (entitlements.tier === "free") return { limit: 0, used: 0, remaining: 0 };
    const limit = entitlements.ocrAiMonthlyLimit;
    const remaining = entitlements.ocrAiRemaining;
    if (typeof limit !== "number" || typeof remaining !== "number") return null;
    return { limit, remaining, used: entitlements.ocrAiUsed ?? Math.max(limit - remaining, 0) };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return null;
  }
}

/** Downscales the original photo for Gemini and returns base64 JPEG. */
async function encodeForAi(uri: string) {
  const { ImageManipulator, SaveFormat } = await import("expo-image-manipulator");
  const { File } = await import("expo-file-system");
  const context = ImageManipulator.manipulate(uri);
  let original: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
  let resized: typeof original;
  let tempUri: string | undefined;
  try {
    original = await context.renderAsync();
    const size = aiImageSize(original.width, original.height);
    if (size) {
      context.resize(size);
      resized = await context.renderAsync();
    }
    const saved = await (resized ?? original).saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
    tempUri = saved.uri;
    if (!saved.base64) throw new Error("OCR_IMAGE_ENCODE");
    return saved.base64;
  } finally {
    if (tempUri && tempUri !== uri) {
      try { new File(tempUri).delete(); } catch { /* Cache may already be evicted. */ }
    }
    resized?.release();
    original?.release();
    context.release();
  }
}

/**
 * Reads the receipt with Gemini through the Picket API. The idempotency key makes a retry of the
 * same capture count once. Never throws for expected outcomes (plan, quota, provider down).
 */
export async function readReceiptWithAi(input: { accessToken: string; imageUri: string; allowance: ReceiptAiQuota; signal?: AbortSignal; idempotencyKey?: string }): Promise<ReceiptAiOutcome> {
  if (!picketApi) return { kind: "error", code: null };
  const allowance = input.allowance;
  if (allowance && allowance.limit <= 0) return { kind: "skipped", reason: "plan", quota: allowance };
  if (allowance && allowance.remaining <= 0) return { kind: "skipped", reason: "quota", quota: allowance };
  try {
    const imageBase64 = await encodeForAi(input.imageUri);
    if (input.signal?.aborted) throw Object.assign(new Error("Aborted"), { name: "AbortError" });
    const response = await picketApi.readReceiptWithAi(input.accessToken, {
      idempotencyKey: input.idempotencyKey ?? Crypto.randomUUID(),
      mimeType: "image/jpeg",
      imageBase64,
    }, input.signal);
    return { kind: "ok", result: response.result, quota: response.quota };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    if (error instanceof ApiError) {
      if (error.status === 403) return { kind: "skipped", reason: "plan", quota: allowance };
      if (error.status === 429) return { kind: "skipped", reason: "quota", quota: allowance && { ...allowance, remaining: 0 } };
      return { kind: "error", code: error.message };
    }
    return { kind: "error", code: null };
  }
}
