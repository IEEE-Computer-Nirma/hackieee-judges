"use client";

import { SignOut as SignOutIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";

/**
 * A link between the admin and judging portals. The other side can take a few seconds to answer, so
 * it shows at once that it was pressed. Next.js starts a navigation over on every click, so clicks
 * while one is on its way are ignored: otherwise clicking again would keep it from ever arriving.
 */
export function PortalLink({ href, className, ...props }: { href: string } & Omit<React.ComponentProps<typeof Link>, "href">) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Link
      href={href}
      prefetch={false}
      aria-busy={pending || undefined}
      onNavigate={(e) => {
        e.preventDefault();
        if (!pending) start(() => router.push(href));
      }}
      className={cn(className, pending && "animate-pulse cursor-progress")}
      {...props}
    />
  );
}

/** For people who are both an admin and a judge: two portals, one click apart. */
export function RoleSwitch({ at, judgeId }: { at: "admin" | "judge"; judgeId: string }) {
  return (
    <nav aria-label="Switch portal" className="group flex rounded-md border border-line p-0.5">
      {[
        { key: "admin", label: "Admin", href: "/admin" },
        { key: "judge", label: "Judging", href: `/judge/${judgeId}` },
      ].map(({ key, label, href }) => (
        <PortalLink
          key={key}
          href={href}
          aria-current={at === key ? "page" : undefined}
          className={cn(
            "flex h-7 flex-1 items-center justify-center rounded-sm px-3 text-[13px] transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]",
            at === key ? "bg-raised text-ink group-has-aria-busy:bg-transparent group-has-aria-busy:text-ink-2" : "text-ink-2 hover:text-ink aria-busy:bg-raised aria-busy:text-ink"
          )}
        >
          {label}
        </PortalLink>
      ))}
    </nav>
  );
}

export function SignOut({ className }: { className?: string }) {
  return (
    <form action="/auth/signout" method="post" className={className}>
      <Button type="submit" variant="quiet" className="px-2.5">
        <SignOutIcon size={16} aria-hidden />
        Sign out
      </Button>
    </form>
  );
}
