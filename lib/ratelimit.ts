import { AppError } from "./errors";

interface Bucket {
  count: number;
  resetAt: number;
}

type GlobalLimit = typeof globalThis & { __ssweRateLimit?: Map<string, Bucket> };
const g = globalThis as GlobalLimit;

function buckets(): Map<string, Bucket> {
  if (!g.__ssweRateLimit) g.__ssweRateLimit = new Map();
  return g.__ssweRateLimit;
}

/**
 * Small in-memory fixed-window rate limiter for authentication and invitation
 * endpoints. In a multi-instance deployment this complements, but does not
 * replace, provider-level rate limiting.
 */
export function rateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const map = buckets();
  if (map.size > 5000) {
    for (const [k, v] of map) if (v.resetAt <= now) map.delete(k);
  }
  const b = map.get(key);
  if (!b || b.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  b.count += 1;
  if (b.count > limit) throw new AppError("RATE_LIMITED");
}

export function resetRateLimitsForTests() {
  if (process.env.NODE_ENV !== "test" && process.env.SSWE_ALLOW_DB_RESET !== "1") return;
  buckets().clear();
}
