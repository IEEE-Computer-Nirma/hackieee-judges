import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { hash } from "@/lib/cache";
import { callDb, isDemo, supabaseUrl } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { AdminUser } from "@/lib/types";

/** Supabase Auth bound to this request's cookies. Use in route handlers, which may set cookies. */
export async function authClient() {
  const url = supabaseUrl();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) throw new AppError("Sign-in isn't set up yet. Add the Supabase keys first.", 503);

  const store = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (all) => all.forEach(({ name, value, options }) => store.set(name, value, options)),
    },
  });
}

type Check = { admin: AdminUser } | { deniedEmail: string };

const CHECK_MS = 60_000;
const checked = new Map<string, { result: Check; expiresAt: number }>();

/**
 * Only accounts on the main site's organizer list (admin_users) get through.
 * The dashboard polls every few seconds, so a verified token is remembered for a minute
 * instead of asking Supabase each time. Removing an organizer takes effect within that minute.
 */
export async function requireAdmin(): Promise<AdminUser> {
  if (isDemo()) return { email: "demo@localhost", name: "Demo organizer", role: "owner" };

  const auth = await authClient();
  const { data } = await auth.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AppError("Sign in to open the admin portal.", 401);

  const key = hash(token);
  let entry = checked.get(key);
  if (!entry || entry.expiresAt < Date.now()) {
    const { data: verified, error } = await auth.auth.getUser(token);
    const email = verified.user?.email;
    if (error || !email) throw new AppError("Your sign-in expired. Sign in again.", 401);
    const admin = await callDb<AdminUser | null>("judging_find_admin", { p_email: email });
    entry = { result: admin ? { admin } : { deniedEmail: email }, expiresAt: Date.now() + CHECK_MS };
    if (checked.size > 200) checked.clear();
    checked.set(key, entry);
  }

  if ("deniedEmail" in entry.result) {
    throw new AppError(`${entry.result.deniedEmail} isn't on the organizer list.`, 403);
  }
  return entry.result.admin;
}
