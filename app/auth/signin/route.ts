import { NextResponse, type NextRequest } from "next/server";
import { authClient } from "@/lib/admin-auth";

/** Starts Google sign-in with the same Supabase project as the main site. */
export async function POST(request: NextRequest) {
  const { origin } = request.nextUrl;
  try {
    const auth = await authClient();
    const { data, error } = await auth.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${origin}/auth/callback`, queryParams: { prompt: "select_account" } },
    });
    if (error) throw error;
    return NextResponse.redirect(data.url, 303);
  } catch (error) {
    console.error("[auth] Could not start sign-in:", error);
    return NextResponse.redirect(`${origin}/admin?error=signin`, 303);
  }
}
