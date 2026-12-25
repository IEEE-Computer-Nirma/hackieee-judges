import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppError, fromDatabase } from "@/lib/errors";

export type Args = Record<string, string | number | boolean | string[] | null>;

export function supabaseUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  return url ? url.replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "") : null;
}

/** Sample data in memory: only under `next dev`, and only while no keys are set. */
export function isDemo(): boolean {
  return process.env.NODE_ENV !== "production" && !supabaseUrl();
}

let client: SupabaseClient | undefined;

function serviceClient(): SupabaseClient {
  const url = supabaseUrl();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new AppError("The portal isn't connected to the database yet. Ask an organizer to add the Supabase keys.", 503);
  }
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

/** Every database access is one of the judging_* functions in supabase/judging-schema.sql. */
export async function callDb<T>(fn: string, args: Args = {}): Promise<T> {
  if (process.env.NODE_ENV !== "production" && isDemo()) {
    const { callDemoDb } = await import("@/dev/demo-db");
    return callDemoDb<T>(fn, args);
  }
  const { data, error } = await serviceClient().rpc(fn, args);
  if (error) throw fromDatabase(error.message);
  return data as T;
}
