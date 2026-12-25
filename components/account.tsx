import { SignOut as SignOutIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";

/** For people who are both an admin and a judge: two portals, one click apart. */
export function RoleSwitch({ at, judgeId }: { at: "admin" | "judge"; judgeId: string }) {
  return (
    <nav aria-label="Switch portal" className="flex rounded-md border border-line p-0.5">
      {[
        { key: "admin", label: "Admin", href: "/admin" },
        { key: "judge", label: "Judging", href: `/judge/${judgeId}` },
      ].map(({ key, label, href }) => (
        <Link
          key={key}
          href={href}
          prefetch={false}
          aria-current={at === key ? "page" : undefined}
          className={cn(
            "flex h-7 flex-1 items-center justify-center rounded-sm px-3 text-[13px] transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]",
            at === key ? "bg-raised text-ink" : "text-ink-2 hover:text-ink"
          )}
        >
          {label}
        </Link>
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
