import Redis from "ioredis";

// Lazily-created singleton. Returns null when REDIS_URL is unset so callers can
// degrade gracefully (e.g. local dev without Redis).
const globalForRedis = globalThis as unknown as {
  redis: Redis | null | undefined;
};

export function getRedis(): Redis | null {
  if (globalForRedis.redis !== undefined) return globalForRedis.redis;

  const url = process.env.REDIS_URL;
  if (!url) {
    globalForRedis.redis = null;
    return null;
  }

  const client = new Redis(url, {
    maxRetriesPerRequest: 3,
    lazyConnect: false,
    enableOfflineQueue: true,
  });
  client.on("error", (e) => console.error("[redis] error", e.message));
  globalForRedis.redis = client;
  return client;
}
