import RedisMock from "ioredis-mock";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BOARD_FRESH_MS, BoardCache, ValueCache, type RedisLike } from "@/lib/cache";
import type { Board } from "@/lib/types";

const board = (revision: number, teams = 0): Board => ({
  revision,
  organizers: [],
  groups: [],
  judges: [],
  projects: Array.from({ length: teams }, (_, i) => ({
    teamId: String(i), teamCode: "", teamName: "", theme: null, groupId: null, title: "", tagline: null, submittedAt: "", updatedAt: "",
  })),
  assignments: [],
  scores: [],
});

/** Same shape as lib/redis.ts, on an in-memory Redis that really runs the Lua script. */
function fakeRedis(): RedisLike {
  const r = new RedisMock();
  return {
    get: (key) => r.get(key),
    set: (key, value, ttl) => r.set(key, value, "EX", ttl),
    lock: async (key, ttl) => (await r.set(key, "1", "PX", ttl, "NX")) === "OK",
    unlock: (key) => r.del(key),
    eval: (script, keys, args) => r.eval(script, keys.length, ...keys, ...args),
  };
}

let time = 1_000_000;
const now = () => time;

beforeEach(async () => {
  time = 1_000_000;
  await new RedisMock().flushall();
});

describe("BoardCache", () => {
  it("reads the database once for a crowd, across servers", async () => {
    const load = vi.fn(async () => board(1));
    const redis = fakeRedis();
    const servers = [1, 2, 3].map(() => new BoardCache(load, redis, now));
    await servers[0].get();
    for (let poll = 0; poll < 6; poll++) {
      time += 3_000;
      await Promise.all(servers.flatMap((s) => [s.get(), s.get(), s.get()]));
    }
    expect(load).toHaveBeenCalledTimes(1);

    time += BOARD_FRESH_MS;
    await Promise.all(servers.map((s) => s.get()));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shows a write on every server without another database read", async () => {
    const load = vi.fn(async () => board(1));
    const redis = fakeRedis();
    const [a, b] = [new BoardCache(load, redis, now), new BoardCache(load, redis, now)];
    await a.get();
    await b.get();
    await a.put(board(2));
    time += 1_500;
    expect((await b.get()).board.revision).toBe(2);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("never lets a slow, older read replace a newer board", async () => {
    const redis = fakeRedis();
    const [a, b] = [1, 2].map(() => new BoardCache(async () => board(9), redis, now));
    await a.put(board(7));
    await b.put(board(6));
    time += 1_500;
    expect((await a.get()).board.revision).toBe(7);
    expect((await b.get()).board.revision).toBe(7);
  });

  it("notices new submissions even when the revision did not change", async () => {
    let teams = 1;
    const cache = new BoardCache(async () => board(1, teams), fakeRedis(), now);
    const first = await cache.get();
    teams = 2;
    time += BOARD_FRESH_MS + 1;
    const second = await cache.get();
    expect(second.board.projects).toHaveLength(2);
    expect(second.etag).not.toBe(first.etag);
  });

  it("keeps serving the last board when the database is down", async () => {
    const load = vi.fn(async () => board(3));
    const cache = new BoardCache(load, fakeRedis(), now);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await cache.get();
    load.mockRejectedValue(new Error("down"));
    time += BOARD_FRESH_MS + 1;
    expect((await cache.get()).board.revision).toBe(3);
  });

  it("works from memory when Redis is missing or failing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const broken = new Proxy({} as RedisLike, { get: () => async () => { throw new Error("no redis"); } });
    for (const redis of [null, broken]) {
      const load = vi.fn(async () => board(1));
      const cache = new BoardCache(load, redis, now);
      await Promise.all([cache.get(), cache.get(), cache.get()]);
      time += 2_000;
      await cache.get();
      expect(load).toHaveBeenCalledTimes(1);
      time += 15_000;
      await cache.get();
      expect(load).toHaveBeenCalledTimes(2);
    }
  });
});

describe("ValueCache", () => {
  it("loads once per key and does not keep results with no lifetime", async () => {
    const cache = new ValueCache(fakeRedis(), now);
    const load = vi.fn(async () => ({ ok: true }));
    await Promise.all([cache.get("a", 60, load), cache.get("a", 60, load)]);
    await cache.get("a", 60, load);
    expect(load).toHaveBeenCalledTimes(1);

    const failing = vi.fn(async () => ({ ok: false }));
    await cache.get("b", (v) => (v.ok ? 60 : 0), failing);
    await cache.get("b", (v) => (v.ok ? 60 : 0), failing);
    expect(failing).toHaveBeenCalledTimes(2);
  });
});
