"use server";

import type { PaymentCustomer } from "@picket/domain";
import { ApiError } from "@picket/api-client";
import { requireApiSession } from "@/core/auth/require-api-session";
import { invalidPromoCheckoutResult } from "./payment-feedback";

// Payment calls run on the web server, not in the browser: the API only allows
// CORS from the production origin, and the access token never has to be read
// by client code. Inputs are re-validated here; the API validates them again.
const ID = /^[a-f0-9-]{36}$/i;
const SKU = /^[a-z0-9_]{3,64}$/;
const KEY = /^[A-Za-z0-9-]{8,120}$/;
const CODE = /^[A-Za-z0-9_-]{3,32}$/;

/**
 * The API caps how many payment codes a customer may create (anti-spam). That
 * answer is returned, not thrown: thrown server-action errors are masked in
 * production builds, so the page could not tell it apart from a failure.
 */
export async function checkoutPayment(
  sku: string,
  key: string,
  code?: string,
): Promise<PaymentCustomer | { rateLimited: true } | { invalidPromo: true }> {
  if (!SKU.test(sku) || !KEY.test(key) || (code !== undefined && !CODE.test(code))) {
    throw new Error("Yêu cầu thanh toán không hợp lệ.");
  }
  const { api, accessToken } = await requireApiSession();
  try {
    return await api.paymentCheckout(accessToken, sku, key, code);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 429) return { rateLimited: true };
      const invalidPromo = invalidPromoCheckoutResult(error.status, code);
      if (invalidPromo) return invalidPromo;
    }
    throw error;
  }
}

export async function paymentOrderAction(id: string, action: "refresh" | "cancel"): Promise<PaymentCustomer> {
  if (!ID.test(id) || (action !== "refresh" && action !== "cancel")) {
    throw new Error("Yêu cầu thanh toán không hợp lệ.");
  }
  const { api, accessToken } = await requireApiSession();
  return api.paymentAction(accessToken, id, action);
}

export async function readPaymentOrder(id: string): Promise<PaymentCustomer> {
  if (!ID.test(id)) throw new Error("Yêu cầu thanh toán không hợp lệ.");
  const { api, accessToken } = await requireApiSession();
  return api.paymentCustomer(accessToken, id);
}
