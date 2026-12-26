import { createHash } from "node:crypto";
import type { Board } from "@/lib/types";

/**
 * Keeps judges and organizers off the database.
 *
 *   browser polls -> this instance's memory -> Redis -> Postgres
 *
 * However many people are watching, the board is read from Postgres at most once
 * per BOARD_FRESH_MS. A saved score returns the new board from the same database
 * call, and that copy goes straight into the cache, so nobody waits for a refresh.
 */

/** The few Redis commands used, so tests can swap in another client. */
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<unknown>;
  /** True when the lock was free. */
  lock(key: string, ttlMs: number): Promise<boolean>;
  unlock(key: string): Promise<unknown>;
  eval(script: string, keys: string[], args: string[]): Promise<unknown>;
}

export interface CachedBoard {
  board: Board;
  etag: string;
}

interface Meta {
  revision: number;
  etag: string;
  fetchedAt: number;
}

/** Only new or edited submissions wait for this. Everything done in the portal shows at once. */
export const BOARD_FRESH_MS = 60_000;
const BOARD_FRESH_WITHOUT_REDIS_MS = 15_000;
const LOCAL_CHECK_MS = 1_000;
const KEEP_SECONDS = 2 * 60 * 60;
const LOCK_MS = 8_000;

const META_KEY = "hackieee:judging:meta:v3";
const LOCK_KEY = "hackieee:judging:lock:v3";
const boardKey = (etag: string) => `hackieee:judging:board:v3:${etag}`;

/**
 * Two servers can finish out of order. Never let an older revision replace a newer one.
 * The board is stored under its own hash first, so the pointer always leads to a full copy.
 */
const STORE_IF_NOT_OLDER = `
local current = redis.call('GET', KEYS[1])
if current then
  local revision = tonumber(string.match(current, '^(%d+)|'))
  if revision and revision > tonumber(ARGV[1]) then return 0 end
end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
return 1`;

const encodeMeta = (m: Meta) => `${m.revision}|${m.etag}|${m.fetchedAt}`;
function decodeMeta(raw: string | null): Meta | null {
  const [revision, etag, fetchedAt] = raw?.split("|") ?? [];
  return etag && fetchedAt ? { revision: Number(revision), etag, fetchedAt: Number(fetchedAt) } : null;
}

export const hash = (value: string) => createHash("sha256").update(value).digest("base64url").slice(0, 22);

export class BoardCache {
  private local: (CachedBoard & { fetchedAt: number; checkedAt: number }) | null = null;
  private inFlight: Promise<CachedBoard> | null = null;

  constructor(
    private readonly load: () => Promise<Board>,
    private readonly redis: RedisLike | null,
    private readonly now: () => number = Date.now
  ) {}

  /** The current board, from the nearest copy that is fresh enough. */
  async get(): Promise<CachedBoard> {
    if (this.local && this.now() - this.local.checkedAt < LOCAL_CHECK_MS) return this.local;
    this.inFlight ??= this.resolve().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /** Stores the board that a write just returned. */
  async put(board: Board): Promise<CachedBoard> {
    const body = JSON.stringify(board);
    const etag = hash(body);
    const fetchedAt = this.now();
    if (!this.local || board.revision >= this.local.board.revision) {
      this.local = { board, etag, fetchedAt, checkedAt: fetchedAt };
    }
    if (this.redis) {
      try {
        await this.redis.set(boardKey(etag), body, KEEP_SECONDS);
        const meta = encodeMeta({ revision: board.revision, etag, fetchedAt });
        await this.redis.eval(STORE_IF_NOT_OLDER, [META_KEY], [String(board.revision), meta, String(KEEP_SECONDS)]);
      } catch (error) {
        console.warn("[cache] Redis write failed, using memory only:", error);
      }
    }
    return { board, etag };
  }

  private async resolve(): Promise<CachedBoard> {
    let shared: Meta | null = null;
    let redisUp = Boolean(this.redis);

    if (this.redis) {
      try {
        shared = decodeMeta(await this.redis.get(META_KEY));
        if (shared && shared.etag !== this.local?.etag && shared.revision >= (this.local?.board.revision ?? 0)) {
          const body = await this.redis.get(boardKey(shared.etag));
          if (body) {
            this.local = { board: JSON.parse(body) as Board, etag: shared.etag, fetchedAt: shared.fetchedAt, checkedAt: 0 };
          }
        }
      } catch (error) {
        console.warn("[cache] Redis read failed, using memory only:", error);
        redisUp = false;
      }
    }

    if (this.local) {
      if (shared?.etag === this.local.etag) this.local.fetchedAt = Math.max(this.local.fetchedAt, shared.fetchedAt);
      const maxAge = redisUp ? BOARD_FRESH_MS : BOARD_FRESH_WITHOUT_REDIS_MS;
      if (this.now() - this.local.fetchedAt < maxAge) return this.checked();
    }
    return this.refresh(redisUp);
  }

  /** Reads Postgres. With Redis, one server does it while the others keep the last copy. */
  private async refresh(redisUp: boolean): Promise<CachedBoard> {
    let locked = false;
    if (redisUp && this.local) {
      locked = await this.redis!.lock(LOCK_KEY, LOCK_MS).catch(() => true);
      if (!locked) return this.checked();
    }
    try {
      return await this.put(await this.load());
    } catch (error) {
      // Judging carries on with the last good copy if the database has a bad moment.
      if (!this.local) throw error;
      console.error("[cache] Database read failed, serving the last board:", error);
      return this.checked();
    } finally {
      if (locked) await this.redis!.unlock(LOCK_KEY).catch(() => undefined);
    }
  }

  private checked(): CachedBoard {
    this.local!.checkedAt = this.now();
    return this.local!;
  }
}

/** Small read-through cache for things that rarely change: one submission, one repository. */
export class ValueCache {
  private readonly local = new Map<string, { value: string; expiresAt: number }>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly redis: RedisLike | null,
    private readonly now: () => number = Date.now
  ) {}

  async get<T>(key: string, ttlSeconds: number | ((value: T) => number), load: () => Promise<T>): Promise<T> {
    const hit = this.local.get(key);
    if (hit && hit.expiresAt > this.now()) return JSON.parse(hit.value) as T;

    const pending = this.inFlight.get(key) as Promise<T> | undefined;
    if (pending) return pending;

    const work = (async () => {
      const shared = await this.redis?.get(key).catch(() => null);
      if (shared) {
        // Memory is only a short-lived copy of Redis, which owns the real expiry.
        this.remember(key, shared, 60);
        return JSON.parse(shared) as T;
      }
      const value = await load();
      const ttl = typeof ttlSeconds === "function" ? ttlSeconds(value) : ttlSeconds;
      if (ttl > 0) {
        const body = JSON.stringify(value);
        this.remember(key, body, ttl);
        await this.redis?.set(key, body, ttl).catch(() => undefined);
      }
      return value;
    })().finally(() => this.inFlight.delete(key));

    this.inFlight.set(key, work);
    return work;
  }

  private remember(key: string, value: string, ttlSeconds: number) {
    if (this.local.size >= 500) this.local.delete(this.local.keys().next().value!);
    this.local.set(key, { value, expiresAt: this.now() + ttlSeconds * 1000 });
  }
}
