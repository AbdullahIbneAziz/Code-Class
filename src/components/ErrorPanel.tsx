"use client";

import { useEffect } from "react";
import { Button, LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { pageWrap } from "@/lib/ui/styles";

/** Friendly error screen for an error.tsx boundary. Never shows the raw message; logs only the digest. */
export function ErrorPanel({ error, retry, home }: { error: unknown; retry: () => void; home: string }) {
  useEffect(() => {
    const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
    console.error("Page error", digest ?? "(no digest)");
  }, [error]);
  return (
    <main id="content" className={pageWrap}>
      <PageHeader title="That didn't work" />
      <Card tone="highlight" as="section">
        <p role="alert">
          Something went wrong on our side, and your page could not load. Nothing you sent has been lost. Please try again.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={() => retry()}>Try again</Button>
          <LinkButton href={home} variant="secondary">
            Back to home
          </LinkButton>
        </div>
      </Card>
    </main>
  );
}
