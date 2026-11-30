/**
 * Runs `load` for every item, at most `concurrency` at a time, and returns the
 * results in input order. Any failure rejects the whole read, so callers never
 * total an incomplete set.
 */
export async function mapBounded<T, R>(
  items: readonly T[],
  concurrency: number,
  load: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  const width = Math.max(1, Math.floor(concurrency));
  for (let i = 0; i < items.length; i += width) {
    results.push(...(await Promise.all(items.slice(i, i + width).map(load))));
  }
  return results;
}
