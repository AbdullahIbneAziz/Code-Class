"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/lib/ui/useHydrated";

const btn = "rounded border border-black/20 px-3 py-1 text-sm hover:bg-black/5 dark:border-white/25 dark:hover:bg-white/10";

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
      <button type="button" disabled={!hydrated || pending} className={btn} onClick={onClick}>
        Clean up files
      </button>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={`mt-1 text-sm${result.ok ? "" : " text-red-600"}`}>
          {result.message}
        </p>
      )}
    </div>
  );
}
