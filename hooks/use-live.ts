"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface LiveError {
  status: number;
  message: string;
}

/**
 * Keeps a view current by asking the server every few seconds. The server answers
 * "nothing new" (304) from its cache almost every time, so this never loads the database.
 * Stops while the tab is hidden and catches up the moment it is visible again.
 */
export function useLive<T extends { revision: number }>(
  url: string,
  intervalMs: number,
  initial: { data: T; etag: string } | null
) {
  const [data, setData] = useState<T | null>(initial?.data ?? null);
  const [error, setError] = useState<LiveError | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const etag = useRef(initial?.etag ?? "");
  const revision = useRef(initial?.data.revision ?? 0);

  /** Another server may lag a second behind. Never step back to an older board. */
  const accept = useCallback((next: T, nextEtag: string) => {
    if (next.revision < revision.current) return;
    revision.current = next.revision;
    etag.current = nextEtag;
    setData(next);
  }, []);

  const send = useCallback(
    async (init?: RequestInit): Promise<LiveError | null> => {
      let failure: LiveError | null = null;
      try {
        const headers: Record<string, string> = init?.body
          ? { "Content-Type": "application/json" }
          : etag.current
            ? { "If-None-Match": `"${etag.current}"` }
            : {};
        const res = await fetch(url, { cache: "no-store", ...init, headers });
        if (res.status !== 304) {
          const body = await res.json();
          if (res.ok) accept(body as T, (res.headers.get("etag") ?? "").replace(/^W\/|"/g, ""));
          else failure = { status: res.status, message: body.error };
        }
      } catch {
        failure = { status: 0, message: "Couldn't reach the server. Check your connection." };
      }
      if (!failure) setCheckedAt(Date.now());
      return failure;
    },
    [url, accept]
  );

  const refresh = useCallback(async () => setError(await send()), [send]);

  /** Sends a change. The reply already holds the new state. Returns an error message, or null. */
  const post = useCallback(
    async (body: unknown): Promise<string | null> => {
      const failure = await send({ method: "POST", body: JSON.stringify(body) });
      if (failure && failure.status >= 400) void refresh();
      return failure?.message ?? null;
    },
    [send, refresh]
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    const tick = async () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") await refresh();
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(tick, intervalMs);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };

    if (initial) timer = setTimeout(tick, intervalMs);
    else void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // `initial` only seeds the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, intervalMs]);

  return { data, error, checkedAt, refresh, post };
}
