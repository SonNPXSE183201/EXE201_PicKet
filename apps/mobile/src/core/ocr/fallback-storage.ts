import type { SQLiteDatabase } from "expo-sqlite";
import { decryptLocalPayload, withLocalOwnerAccess } from "@/core/sync/offline-cache";

type LegacyImageIntent = { owner: string; captureId: string; imageRef: string };

async function storedFallbackImageReferences(owner: string, database: () => Promise<SQLiteDatabase>): Promise<string[]> {
  const rows = await (await database()).getAllAsync<{ capture_id: string; payload: string }>(
    "SELECT capture_id,payload FROM capture_ocr_intents WHERE owner_id=?", owner);
  return Promise.all(rows.map(async row => {
    if (!row.payload.startsWith("enc-v1:")) throw new Error("Invalid encrypted OCR intent");
    const intent = await decryptLocalPayload<LegacyImageIntent>(row.payload, `capture-ocr:${owner}:${row.capture_id}`);
    if (intent.owner !== owner || intent.captureId !== row.capture_id || typeof intent.imageRef !== "string" || !intent.imageRef) {
      throw new Error("Invalid OCR image reference");
    }
    return intent.imageRef;
  }));
}
export function fallbackImageReferences(owner: string, database: () => Promise<SQLiteDatabase>) {
  return withLocalOwnerAccess(owner, () => storedFallbackImageReferences(owner, database));
}
