"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface LiveError {
  status: number;
  message: string;
}

/**
 * Keeps a view current by asking the server every few seconds. The server answers
 * "nothing new" (304) from its cache almost every time, so this never loads the database.
 * Stops while the tab is hidden and catches up the moment it is visible again. Also stops
 * once the person is signed out, so a forgotten tab costs nothing.
 */
export function useLive<T extends { revision: number }>(
  url: string,
  intervalMs: number,
  initial: { data: T; etag: string }
) {
  const [data, setData] = useState<T>(initial.data);
  const [error, setError] = useState<LiveError | null>(null);
  const etag = useRef(initial.etag);
  const revision = useRef(initial.data.revision);

  /** Another server may lag a second behind. Never step back to an older board. */
  const accept = useCallback((next: T, nextEtag: string) => {
    if (next.revision < revision.current) return;
    revision.current = next.revision;
    etag.current = nextEtag;
    setData(next);
  }, []);

  const send = useCallback(
    async (init?: RequestInit): Promise<LiveError | null> => {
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
          else return { status: res.status, message: body.error };
        }
        return null;
      } catch {
        return { status: 0, message: "Couldn't reach the server. Check your connection." };
      }
    },
    [url, accept]
  );

  const refresh = useCallback(async () => {
    const failure = await send();
    setError(failure);
    return failure;
  }, [send]);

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
      const failure = document.visibilityState === "visible" ? await refresh() : null;
      if (stopped || failure?.status === 401 || failure?.status === 403) return;
      clearTimeout(timer);
      timer = setTimeout(tick, intervalMs);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };

    timer = setTimeout(tick, intervalMs);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, intervalMs]);

  return { data, error, post };
}
