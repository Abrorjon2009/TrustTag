/**
 * Parse `?limit=&offset=` query params for list endpoints.
 * Responses stay plain arrays (backward compatible); clients infer
 * "has more" from `data.length === limit`.
 */
export function parsePaging(
  query: Record<string, unknown>,
  defaultLimit = 50,
  maxLimit = 100
): { take: number; skip: number } {
  const rawLimit = parseInt(String(query.limit ?? ''), 10);
  const rawOffset = parseInt(String(query.offset ?? ''), 10);
  const take = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const skip = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.min(rawOffset, 100_000) : 0;
  return { take, skip };
}
