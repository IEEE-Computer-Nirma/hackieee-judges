import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { hash } from "@/lib/cache";
import { callDb, isDemo, supabaseUrl } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { EXAMPLE } from "@/lib/example";
import { requireId } from "@/lib/http";
import { decryptPassword, readSession, samePassword, writeSession } from "@/lib/password";
import { getBoard } from "@/lib/store";
import type { Person } from "@/lib/types";
import { findPerson, usedOAuth } from "@/lib/views";

/** Who you can be on sample data, before the keys are added. */
export const DEMO_COOKIE = "judging-demo";
export const DEMO_SECRET = "sample data";
export const DEMO_ACCOUNTS = [
  { email: "organizer@example.com", label: "Sample organizer" },
  { email: "meera.iyer@example.com", label: "Sample judge" },
];

/** Holds a password session. Signing in with Google replaces it. */
export const PASSWORD_COOKIE = "judging-session";
const PASSWORD_DAYS = 7;

/** Signs password sessions and encrypts passwords. A key only the server has, so there is nothing extra to set up. */
export function serverSecret(): string {
  if (isDemo()) return DEMO_SECRET;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) throw new AppError("Sign-in isn't set up yet. An organizer has to add the Supabase keys first.", 503);
  return key;
}

/** Checks a judge's email and password, and remembers them on this device when they match. */
export async function signInWithPassword(email: string, password: string): Promise<"ok" | "wrong" | "wait"> {
  const found = await callDb<{ judgeId: string; setAt: number; password: string | null } | null>("judging_password", { p_email: email });
  if (!found) return "wrong";
  if (!found.password) return "wait";
  const actual = decryptPassword(found.password, serverSecret());
  if (actual === null || !samePassword(password, actual)) return "wrong";

  const maxAge = PASSWORD_DAYS * 24 * 60 * 60;
  const session = { judgeId: found.judgeId, setAt: found.setAt, until: Date.now() + maxAge * 1000 };
  (await cookies()).set(PASSWORD_COOKIE, writeSession(session, serverSecret()), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge,
  });
  return "ok";
}

/** Ends when the person is removed or gets a new password. */
async function passwordEmail(): Promise<string | null> {
  const cookie = (await cookies()).get(PASSWORD_COOKIE)?.value;
  const session = cookie ? readSession(cookie, serverSecret()) : null;
  if (!session) return null;
  const { board } = await getBoard();
  return board.judges.find((j) => j.id === session.judgeId && j.isActive && j.passwordSetAt === session.setAt)?.email ?? null;
}

/** Supabase Auth bound to this request's cookies. */
export async function authClient() {
  // First, so a build without keys knows these pages depend on the visitor.
  const store = await cookies();
  const url = supabaseUrl();
  // Supabase renamed this key. Either name works, so a project can switch when it likes.
  const key = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim();
  if (!url || !key) throw new AppError("Sign-in isn't set up yet. An organizer has to add the Supabase keys first.", 503);

  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (all) => {
        try {
          all.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Pages can't set cookies. A renewed session is stored by the next API call instead.
        }
      },
    },
  });
}

const REMEMBER_MS = 5 * 60_000;
const verified = new Map<string, { email: string; until: number }>();

/** The Google account behind this request. Each token is checked once, then remembered for 5 minutes. */
async function googleEmail(): Promise<string | null> {
  if (isDemo()) return (await cookies()).get(DEMO_COOKIE)?.value ?? null;

  const { auth } = await authClient();
  const token = (await auth.getSession()).data.session?.access_token;
  if (!token) return null;

  const key = hash(token);
  const known = verified.get(key);
  if (known && known.until > Date.now()) return known.email;

  const claims = (await auth.getClaims(token)).data?.claims;
  if (!claims?.email || !usedOAuth(claims.amr)) return null;
  if (verified.size > 500) verified.clear();
  verified.set(key, { email: claims.email, until: Date.now() + REMEMBER_MS });
  return claims.email;
}

/** Null when nobody is signed in. `person` is null when the account is not on the list. */
export async function currentPerson(): Promise<{ email: string; person: Person | null } | null> {
  const email = (await passwordEmail()) ?? (await googleEmail());
  return email ? { email, person: findPerson((await getBoard()).board, email) } : null;
}

export async function requirePerson(): Promise<Person> {
  const who = await currentPerson();
  if (!who) throw new AppError("Your sign-in ended.", 401);
  if (!who.person) throw new AppError(`${who.email} isn't on the judging list any more.`, 403);
  return who.person;
}

export async function requireAdmin(): Promise<Person> {
  const person = await requirePerson();
  if (!person.isAdmin) throw new AppError("Only organizers can use the admin portal.", 403);
  return person;
}

/** Judges open only the teams they were given, and the example. Admins open any. */
export async function requireTeam(teamId: string): Promise<string> {
  requireId(teamId);
  const me = await requirePerson();
  const { board } = await getBoard();
  const isRemoved = board.projects.some((p) => p.teamId === teamId && p.isRemoved);
  if (!me.isAdmin && (isRemoved || (teamId !== EXAMPLE.teamId && !board.assignments.some((a) => a.teamId === teamId && a.judgeId === me.judgeId)))) {
    throw new AppError("This team isn't on your list any more.", 403);
  }
  return teamId;
}
