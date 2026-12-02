"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { unlockSolutionForAllAction } from "@/actions/homework";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { useHydrated } from "@/lib/ui/useHydrated";
import { settle } from "@/lib/ui/messages";

export function UnlockSolution({ assignmentId, unlocked }: { assignmentId: string; unlocked: boolean }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onConfirm() {
    setError(null);
    startTransition(async () => {
      const r = await settle(unlockSolutionForAllAction(assignmentId));
      if (!r.ok) setError(r.message);
      else router.refresh();
      setConfirming(false);
    });
  }

  return (
    <section className="mt-4">
      {unlocked ? (
        <p className="text-sm">Unlocked for everyone. Each student still waits for their own deadline.</p>
      ) : confirming ? (
        <Notice tone="warn">
          <p className="text-sm">
            Students who didn&apos;t submit will also see the solution, but only after their own deadline. This can&apos;t be
            undone.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={!hydrated || pending} onClick={onConfirm}>
              Confirm unlock
            </Button>
            <Button variant="secondary" size="sm" disabled={pending} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </Notice>
      ) : (
        <Button variant="secondary" size="sm" disabled={!hydrated} onClick={() => setConfirming(true)}>
          Unlock solution for everyone
        </Button>
      )}
      {error && (
        <div className="mt-2">
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        </div>
      )}
    </section>
  );
}
