import Link from "next/link";
import { buttonClass, Notice } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="grid min-h-(--screen) place-items-center">
      <Notice
        title="This page isn't here"
        action={<Link href="/" className={buttonClass("primary")}>Pick your name</Link>}
      >
        If you opened a saved judge link, that judge may have been removed from the panel.
      </Notice>
    </main>
  );
}
