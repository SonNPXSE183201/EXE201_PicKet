import type { PicketApiClient } from "@picket/api-client";
import type { Transaction, TransactionSplit } from "@picket/domain";
import { mapBounded } from "./bounded-parallel";
import { vietnamDate } from "./overview";

const splitIdsPerRequest = 25;
const splitConcurrency = 4;

export async function loadSpendingSplits(
  api: PicketApiClient,
  token: string,
  rows: Transaction[],
  month: string,
) {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.deletedAt || vietnamDate(row.occurredAt).slice(0, 7) !== month)
      continue;
    if (row.kind === "expense") ids.add(row.id);
    if (row.refundOfTransactionId) {
      ids.add(row.id);
      ids.add(row.refundOfTransactionId);
    }
  }
  const all = [...ids],
    chunks: string[][] = [];
  for (let i = 0; i < all.length; i += splitIdsPerRequest)
    chunks.push(all.slice(i, i + splitIdsPerRequest));
  // Independent chunks: read a few at a time instead of one after another,
  // and keep the original order so totals stay deterministic.
  const pages = await mapBounded(chunks, splitConcurrency, (chunk) =>
    api.listTransactionSplitsByIds(token, chunk),
  );
  const splits: TransactionSplit[] = pages.flatMap((page) => page.splits);
  return splits;
}
