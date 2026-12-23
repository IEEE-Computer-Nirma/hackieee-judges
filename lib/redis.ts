import "server-only";
import { Redis } from "@upstash/redis";
import type { RedisLike } from "@/lib/cache";

/** Upstash over HTTPS, or null when no keys are set (the app then caches in memory). */
export function createRedis(): RedisLike | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;

  const redis = new Redis({ url, token, automaticDeserialization: false });
  return {
    get: (key) => redis.get<string>(key),
    set: (key, value, ttlSeconds) => redis.set(key, value, { ex: ttlSeconds }),
    lock: async (key, ttlMs) => (await redis.set(key, "1", { nx: true, px: ttlMs })) === "OK",
    unlock: (key) => redis.del(key),
    eval: (script, keys, args) => redis.eval(script, keys, args),
  };
}
