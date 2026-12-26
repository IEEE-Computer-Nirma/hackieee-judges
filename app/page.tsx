import { redirect } from "next/navigation";
import { SignIn } from "@/components/sign-in";
import { currentPerson, DEMO_ACCOUNTS } from "@/lib/auth";
import { isDemo } from "@/lib/db";
import { AppError } from "@/lib/errors";

const PROBLEMS: Record<string, string> = {
  failed: "Sign-in didn't finish. Try again.",
  setup: "The portal isn't set up yet. An organizer has to add the Supabase keys and run the latest judging-schema.sql.",
  wrong: "That email and password don't match. Try again, or ask an organizer for a new password.",
  wait: "Too many tries. Wait 10 minutes, or continue with Google.",
  demo: "Google sign-in starts working once the Supabase keys are added. Until then, use a sample account.",
};

async function look() {
  try {
    return { who: await currentPerson(), problem: null };
  } catch (error) {
    console.error("[sign-in]", error);
    const problem = error instanceof AppError ? error.message : "The portal can't reach its database right now. Try again in a moment.";
    return { who: null, problem };
  }
}

/** The way in for everyone. Signed-in people go straight on to their own portal. */
export default async function FrontPage({ searchParams }: PageProps<"/">) {
  const { signin } = await searchParams;
  const { who, problem } = await look();
  if (who?.person) redirect(who.person.isAdmin ? "/admin" : `/judge/${who.person.judgeId}`);

  return (
    <SignIn
      problem={problem ?? (typeof signin === "string" ? (PROBLEMS[signin] ?? null) : null)}
      unknownEmail={who?.email ?? null}
      samples={isDemo() ? DEMO_ACCOUNTS : []}
    />
  );
}
