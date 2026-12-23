import { NextResponse, type NextRequest } from "next/server";
import { authClient } from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  if (code) {
    const auth = await authClient();
    const { error } = await auth.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/admin`);
    console.error("[auth] Code exchange failed:", error.message);
  }
  return NextResponse.redirect(`${origin}/admin?error=signin`);
}
