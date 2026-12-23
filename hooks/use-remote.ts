"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

type Entry = { status: "loading" } | { status: "ok"; data: unknown } | { status: "error"; message: string };

/** Loaded once per page visit and kept, so going back to a team is instant. */
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const LOADING: Entry = { status: "loading" };

function set(url: string, entry: Entry) {
  entries.set(url, entry);
  listeners.forEach((notify) => notify());
}

async function fetchEntry(url: string, as: "json" | "text"): Promise<Entry> {
  try {
    const res = await fetch(url);
    if (as === "text") {
      return res.ok ? { status: "ok", data: await res.text() } : { status: "error", message: "This file couldn't be loaded." };
    }
    const body = await res.json();
    return res.ok ? { status: "ok", data: body } : { status: "error", message: body.error };
  } catch {
    return { status: "error", message: "Couldn't reach the server. Check your connection." };
  }
}

export function prefetch(url: string, as: "json" | "text" = "json") {
  if (entries.has(url)) return;
  entries.set(url, LOADING);
  void fetchEntry(url, as).then((entry) => set(url, entry));
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

export function useRemote<T>(url: string | null, as: "json" | "text" = "json") {
  useEffect(() => {
    if (url) prefetch(url, as);
  }, [url, as]);

  const entry = useSyncExternalStore(
    subscribe,
    () => (url && entries.get(url)) || LOADING,
    () => LOADING
  );
  const retry = useCallback(() => {
    if (!url) return;
    set(url, LOADING);
    void fetchEntry(url, as).then((next) => set(url, next));
  }, [url, as]);

  return {
    data: entry.status === "ok" ? (entry.data as T) : null,
    error: entry.status === "error" ? entry.message : null,
    retry,
  };
}
