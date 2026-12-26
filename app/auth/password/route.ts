import { NextResponse, type NextRequest } from "next/server";
import { signInWithPassword } from "@/lib/auth";
import { AppError } from "@/lib/errors";

/** Signs in with the email and password an admin set under Judges. */
export async function POST(request: NextRequest) {
  const { origin } = request.nextUrl;
  try {
    const form = await request.formData();
    const result = await signInWithPassword(String(form.get("email")), String(form.get("password")).slice(0, 200));
    return NextResponse.redirect(result === "ok" ? origin : `${origin}/?signin=${result}`, 303);
  } catch (error) {
    console.error("[auth] Password sign-in failed:", error);
    return NextResponse.redirect(`${origin}/?signin=${error instanceof AppError ? "setup" : "failed"}`, 303);
  }
}
