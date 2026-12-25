import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { authClient, DEMO_COOKIE } from "@/lib/auth";
import { isDemo } from "@/lib/db";

export async function POST(request: NextRequest) {
  if (isDemo()) {
    (await cookies()).delete(DEMO_COOKIE);
  } else {
    // "local" ends this portal's session only, not the one on the main site.
    const { auth } = await authClient();
    await auth.signOut({ scope: "local" });
  }
  return NextResponse.redirect(request.nextUrl.origin, 303);
}
