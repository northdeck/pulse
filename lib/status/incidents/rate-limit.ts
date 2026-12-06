import { isIP } from "node:net";

const requestLimit = 10;
const windowMs = 60_000;
const maxTrackedClients = 10_000;

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface RateLimitState {
  clients: Map<string, RateLimitBucket>;
  lastPrunedAt: number;
}

const globalState = globalThis as typeof globalThis & {
  __northdeckIncidentWriteRateLimit?: RateLimitState;
};
const state =
  globalState.__northdeckIncidentWriteRateLimit ??
  (globalState.__northdeckIncidentWriteRateLimit = {
    clients: new Map<string, RateLimitBucket>(),
    lastPrunedAt: 0,
  });

function getClientAddress(request: Request) {
  const candidates = [
    request.headers.get("x-real-ip")?.trim(),
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
  ];
  return candidates.find((candidate) => candidate && isIP(candidate)) ?? "unknown";
}

function getBucketKey(request: Request) {
  return `${getClientAddress(request)}:${request.method}`;
}

function pruneExpiredBuckets(now: number) {
  if (now - state.lastPrunedAt < windowMs) return;

  for (const [client, bucket] of state.clients) {
    if (bucket.resetAt <= now) state.clients.delete(client);
  }
  state.lastPrunedAt = now;
}

function evictOldestBucket() {
  const oldest = state.clients.keys().next();
  if (!oldest.done) state.clients.delete(oldest.value);
}

export function checkIncidentWriteRateLimit(
  request: Request
): Response | undefined {
  const now = Date.now();
  pruneExpiredBuckets(now);

  const bucketKey = getBucketKey(request);
  let bucket = state.clients.get(bucketKey);
  if (!bucket || bucket.resetAt <= now) {
    if (!bucket && state.clients.size >= maxTrackedClients) {
      evictOldestBucket();
    }
    bucket = { count: 0, resetAt: now + windowMs };
  }

  if (bucket.count >= requestLimit) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    state.clients.delete(bucketKey);
    state.clients.set(bucketKey, bucket);
    return Response.json(
      { error: "Too many incident changes. Try again shortly." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(retryAfter),
          "RateLimit-Limit": String(requestLimit),
          "RateLimit-Remaining": "0",
          "RateLimit-Reset": String(retryAfter),
        },
      }
    );
  }

  bucket.count += 1;
  state.clients.delete(bucketKey);
  state.clients.set(bucketKey, bucket);
  return undefined;
}
