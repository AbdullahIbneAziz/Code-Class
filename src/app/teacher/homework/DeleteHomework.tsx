"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteHomeworkAction } from "@/actions/homework";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { settle } from "@/lib/ui/messages";

export function DeleteHomework({ id, kind = "homework" }: { id: string; kind?: "homework" | "test" }) {
  const base = kind === "test" ? "/teacher/tests" : "/teacher/homework";
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onDelete() {
    setError(null);
    startTransition(async () => {
      const r = await settle(deleteHomeworkAction(id));
      if (!r.ok) {
        setError(r.message);
        setConfirming(false);
      } else router.push(base);
    });
  }

  return (
    <section className="rounded-[22px] border-2 border-danger bg-danger-soft p-4 text-ink sm:p-5">
      <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Danger zone</h2>
      <p className="mt-1 text-sm">
        {kind === "test" ? "Deleting a class test can't be undone." : "Deleting homework can't be undone."}
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {confirming ? (
          <>
            <Button variant="danger" size="sm" disabled={pending} onClick={onDelete}>
              Confirm delete
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
            {kind === "test" ? "Delete test" : "Delete homework"}
          </Button>
        )}
      </div>
      {error && (
        <div className="mt-3">
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        </div>
      )}
    </section>
  );
}
