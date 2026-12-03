"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/lib/ui/useHydrated";
import { Button } from "@/components/ui/Button";
import { alertError } from "@/lib/ui/styles";


export function CleanUpFiles({
  action,
}: {
  action: () => Promise<{ ok: boolean; message: string }>;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  function onClick() {
    setResult(null);
    startTransition(async () => {
      const r = await action();
      setResult(r);
      if (r.ok) router.refresh();
    });
  }

  return (
    <div className="mt-2">
      <Button variant="secondary" size="sm" disabled={!hydrated || pending} onClick={onClick}>
        Clean up files
      </Button>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={`mt-1 text-sm${result.ok ? "" : ` ${alertError}`}`}>
          {result.message}
        </p>
      )}
    </div>
  );
}
