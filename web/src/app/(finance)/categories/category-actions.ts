"use server";

import type { Category } from "@picket/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireApiSession } from "@/core/auth/require-api-session";

const categoryKinds = new Set<Category["kind"]>(["expense", "income", "both"]);

function parseName(data: FormData) {
  const value = String(data.get("name") ?? "").trim();
  if (!value || value.length > 80) throw new Error("Invalid name");
  return value;
}

function parseKind(data: FormData): Category["kind"] {
  const value = String(data.get("kind") ?? "").trim() as Category["kind"];
  if (!categoryKinds.has(value)) throw new Error("Invalid category kind");
  return value;
}

function parseOptional(data: FormData, key: string, max: number) {
  const value = String(data.get(key) ?? "").trim();
  if (value.length > max) throw new Error(`Invalid ${key}`);
  return value || null;
}

function parseId(data: FormData, key: string) {
  const value = String(data.get(key) ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(value)) throw new Error(`Invalid ${key}`);
  return value;
}

function parseVersion(data: FormData) {
  const raw = String(data.get("version") ?? "");
  if (!/^\d+$/.test(raw)) throw new Error("Invalid version");
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error("Invalid version");
  return value;
}

export async function createCategoryWithIcon(data: FormData) {
  const name = parseName(data);
  const kind = parseKind(data);
  const color = parseOptional(data, "color", 16);
  const icon = parseOptional(data, "icon", 40);
  try {
    const { accessToken, api, claims } = await requireApiSession();
    await api.createCategory(
      accessToken,
      { name, kind, color, icon },
      `${claims.sub}:${crypto.randomUUID()}`,
    );
  } catch {
    redirect("/categories/new?error=save_failed");
  }
  revalidatePath("/categories");
  revalidatePath("/dashboard");
  redirect("/categories");
}

export async function updateCategoryWithIcon(data: FormData) {
  const categoryId = parseId(data, "id");
  const expectedVersion = parseVersion(data);
  const name = parseName(data);
  const kind = parseKind(data);
  const color = parseOptional(data, "color", 16);
  const icon = parseOptional(data, "icon", 40);
  try {
    const { accessToken, api } = await requireApiSession();
    await api.updateCategory(accessToken, categoryId, {
      expectedVersion,
      name,
      kind,
      color,
      icon,
    });
  } catch {
    redirect(`/categories/${categoryId}?error=save_failed`);
  }
  revalidatePath("/categories");
  revalidatePath(`/categories/${categoryId}`);
  revalidatePath("/dashboard");
  redirect("/categories");
}
