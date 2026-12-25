import { NextResponse, type NextRequest } from "next/server";
import { authClient } from "@/lib/auth";

/** Google sends people back here. The front page then opens the right portal for them. */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  if (code) {
    const { auth } = await authClient();
    const { error } = await auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(origin);
    console.error("[auth] Code exchange failed:", error.message);
  }
  return NextResponse.redirect(`${origin}/?signin=failed`);
}
