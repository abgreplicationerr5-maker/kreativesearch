// In-memory sliding-window burst limiter. One window per API key id.
export const BURST_LIMIT = 15;
export const BURST_WINDOW_MS = 60_000;

const buckets = new Map<string, number[]>();

export interface BurstResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  reset: number;
  retryAfter: number;
}

export function checkBurst(keyId: string): BurstResult {
  const now = Date.now();
  const windowStart = now - BURST_WINDOW_MS;
  const list = (buckets.get(keyId) ?? []).filter((time) => time > windowStart);

  if (list.length >= BURST_LIMIT) {
    buckets.set(keyId, list);
    const oldest = list[0];
    return {
      allowed: false,
      limit: BURST_LIMIT,
      remaining: 0,
      reset: Math.ceil((oldest + BURST_WINDOW_MS) / 1000),
      retryAfter: Math.max(1, Math.ceil((oldest + BURST_WINDOW_MS - now) / 1000)),
    };
  }

  list.push(now);
  buckets.set(keyId, list);

  if (buckets.size > 5000) {
    for (const [id, times] of buckets) {
      if (!times.some((time) => time > windowStart)) buckets.delete(id);
    }
  }

  const oldest = list[0];
  return {
    allowed: true,
    limit: BURST_LIMIT,
    remaining: Math.max(0, BURST_LIMIT - list.length),
    reset: Math.ceil((oldest + BURST_WINDOW_MS) / 1000),
    retryAfter: 0,
  };
}

export function secondsUntilUtcMidnight(): number {
  const now = new Date();
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
  return Math.max(1, Math.ceil((midnight - now.getTime()) / 1000));
}
