import { GoogleLogo } from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { Button, Wordmark } from "@/components/ui";

function Entry({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-(--screen) max-lg:grid-rows-[200px_1fr] lg:grid-cols-[minmax(360px,5fr)_7fr]">
      <div className="relative overflow-hidden p-6 sm:p-10">
        <Image src="/dunes.webp" alt="" fill priority sizes="(min-width: 1024px) 42vw, 100vw" className="object-cover object-[66%_50%]" />
        <Link href="/" aria-label="HackIEEE Judges Portal home" className="relative inline-block rounded-sm">
          <Wordmark />
        </Link>
      </div>
      <main className="flex flex-col px-6 py-10 sm:px-10 lg:justify-center lg:px-20">
        <div className="max-w-sm animate-rise">
          <h1 className="text-[28px] leading-tight font-medium tracking-[-0.01em] text-balance">{title}</h1>
          {children}
          <p className="mt-10 text-[13px] text-ink-2">
            Judges don&apos;t sign in. <Link href="/" className="text-sand underline underline-offset-4">Pick your name</Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export function SignIn({ failed }: { failed: boolean }) {
  return (
    <Entry title="Judging admin">
      <p className="mt-3 text-[15px] text-ink-2">Use the Google account you manage the HackIEEE site with.</p>
      {failed && <p role="alert" className="mt-4 text-alert">Sign-in didn&apos;t finish. Try again.</p>}
      <form action="/auth/signin" method="post" className="mt-7">
        <Button type="submit" variant="primary" className="h-11 px-5">
          <GoogleLogo size={18} weight="bold" aria-hidden />
          Sign in with Google
        </Button>
      </form>
    </Entry>
  );
}

export function AccessDenied({ message }: { message: string }) {
  return (
    <Entry title="This account can't open the admin portal">
      <p className="mt-3 text-[15px] text-ink-2">{message} Ask an owner to add it on the main site, or use another account.</p>
      <form action="/auth/signout" method="post" className="mt-7">
        <Button type="submit" variant="primary" className="h-11 px-5">Use another account</Button>
      </form>
    </Entry>
  );
}
