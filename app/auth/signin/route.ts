import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { authClient, DEMO_COOKIE, PASSWORD_COOKIE } from "@/lib/auth";
import { isDemo } from "@/lib/db";
import { AppError } from "@/lib/errors";

/** Starts Google sign-in with the same Supabase project as the main site. */
export async function POST(request: NextRequest) {
  const { origin } = request.nextUrl;

  if (isDemo()) {
    const account = (await request.formData()).get("account");
    if (!account) return NextResponse.redirect(`${origin}/?signin=demo`, 303);
    const store = await cookies();
    store.set(DEMO_COOKIE, String(account), { httpOnly: true, sameSite: "lax" });
    store.delete(PASSWORD_COOKIE);
    return NextResponse.redirect(origin, 303);
  }

  try {
    const { auth } = await authClient();
    const { data, error } = await auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${origin}/auth/callback`, queryParams: { prompt: "select_account" } },
    });
    if (error) throw error;
    return NextResponse.redirect(data.url, 303);
  } catch (error) {
    console.error("[auth] Could not start sign-in:", error);
    return NextResponse.redirect(`${origin}/?signin=${error instanceof AppError ? "setup" : "failed"}`, 303);
  }
}
