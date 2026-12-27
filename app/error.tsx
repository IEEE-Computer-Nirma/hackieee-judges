"use client";

import { Button, Notice } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="grid min-h-(--screen) place-items-center">
      <Notice title="Something went wrong" action={<Button variant="primary" onClick={reset}>Try again</Button>} />
    </main>
  );
}
