import Link from "next/link";
import { buttonClass, Notice } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="grid min-h-(--screen) place-items-center">
      <Notice
        title="This page isn't here"
        action={<Link href="/" className={buttonClass("primary")}>Go to the start</Link>}
      >
        It may be an old link, or that judge was removed from the panel.
      </Notice>
    </main>
  );
}
