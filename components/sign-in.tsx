import { GoogleLogo } from "@phosphor-icons/react/dist/ssr";
import Image from "next/image";
import { Alert, Button, Wordmark } from "@/components/ui";

/** The first screen for judges and organizers alike. What opens next depends on the account. */
export function SignIn({
  problem,
  unknownEmail,
  samples,
}: {
  problem: string | null;
  /** Signed in with Google, but on neither list. */
  unknownEmail: string | null;
  samples: { email: string; label: string }[];
}) {
  return (
    <div className="grid min-h-(--screen) max-lg:grid-rows-[minmax(200px,34dvh)_1fr] lg:grid-cols-[minmax(440px,5fr)_7fr]">
      <main className="flex flex-col px-6 py-10 sm:px-10 lg:order-first lg:px-16 lg:py-12">
        <Wordmark className="h-[13px] self-start max-lg:hidden" />
        <div className="my-auto w-full max-w-sm animate-rise">
          <h1 className="text-[32px] leading-[1.15] font-medium tracking-[-0.015em] text-balance">
            {unknownEmail ? "This account isn't on the list" : "Sign in to the judges portal"}
          </h1>
          <p className="mt-3 text-[15px] text-ink-2">
            {unknownEmail ? (
              <>
                You&apos;re signed in as <span className="wrap-anywhere text-ink">{unknownEmail}</span>. Ask an organizer to add this email, or use
                another account.
              </>
            ) : (
              "Use the Google account the organizers added for you. Judges go to their teams, organizers to the admin portal."
            )}
          </p>
          {problem && <Alert className="mt-6">{problem}</Alert>}
          <form action="/auth/signin" method="post" className="mt-8">
            <Button type="submit" variant="primary" className="h-12 w-full text-[15px]">
              <GoogleLogo size={18} weight="bold" aria-hidden />
              {unknownEmail ? "Use another Google account" : "Continue with Google"}
            </Button>
          </form>
          {samples.length > 0 && (
            <form action="/auth/signin" method="post" className="mt-8 border-t border-line pt-6">
              <p className="text-[13px] text-ink-2">No keys yet, so try it with a sample account:</p>
              <div className="mt-3 flex gap-2">
                {samples.map(({ email, label }) => (
                  <Button key={email} type="submit" name="account" value={email} className="flex-1">
                    {label}
                  </Button>
                ))}
              </div>
            </form>
          )}
        </div>
        <p className="text-[13px] text-ink-3 max-lg:hidden">HackIEEE 2027, software engineering track</p>
      </main>
      <div className="relative overflow-hidden max-lg:order-first">
        <Image src="/dunes.webp" alt="" fill priority sizes="(min-width: 1024px) 58vw, 100vw" className="object-cover object-[60%_50%]" />
        <Wordmark className="absolute top-6 left-6 h-[13px] sm:left-10 lg:hidden" />
      </div>
    </div>
  );
}
