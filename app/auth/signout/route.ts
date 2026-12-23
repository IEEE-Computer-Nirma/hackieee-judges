import { NextResponse, type NextRequest } from "next/server";
import { authClient } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  // "local" ends this portal's session only, not the organizer's session on the main site.
  const auth = await authClient();
  await auth.auth.signOut({ scope: "local" });
  return NextResponse.redirect(`${request.nextUrl.origin}/admin`, 303);
}
