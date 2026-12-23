"use client";

import { Button, Notice } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="grid min-h-(--screen) place-items-center">
      <Notice title="This page couldn't be loaded" action={<Button variant="primary" onClick={reset}>Try again</Button>}>
        Your saved scores are safe, and unsaved ones are still on this device.
      </Notice>
    </main>
  );
}
