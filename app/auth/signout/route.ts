import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { authClient, PASSWORD_COOKIE } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const store = await cookies();
  store.delete(PASSWORD_COOKIE);
  // "local" ends this portal's session only, not the one on the main site.
  const { auth } = await authClient();
  await auth.signOut({ scope: "local" });
  return NextResponse.redirect(request.nextUrl.origin, 303);
}
