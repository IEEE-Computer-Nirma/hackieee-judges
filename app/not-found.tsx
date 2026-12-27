import Link from "next/link";
import { buttonClass, Notice } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="grid min-h-(--screen) place-items-center">
      <Notice
        title="Page not found"
        action={<Link href="/" className={buttonClass("primary")}>Go to sign-in</Link>}
      />
    </main>
  );
}
