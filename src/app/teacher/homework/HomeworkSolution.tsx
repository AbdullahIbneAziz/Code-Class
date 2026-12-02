"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DownloadButton } from "@/components/DownloadButton";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { uploadAndAttach, uploadAndReplace } from "@/lib/files/attach";
import type { FileRow } from "@/lib/files/types";
import { ALLOWED_EXT, BUCKET, validateFile } from "@/lib/files/rules";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { useHydrated } from "@/lib/ui/useHydrated";
import { muted, breakText } from "@/lib/ui/styles";

const ACCEPT = ALLOWED_EXT.solution.map((e) => "." + e).join(",");

export function HomeworkSolution({ assignmentId, solution }: { assignmentId: string; solution: FileRow | null }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const label = solution ? "Replace solution" : "Upload solution";

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const f = el.files?.[0];
    el.value = "";
    if (!f) return;
    setError(null);
    const v = validateFile(f, "solution");
    if (!v.ok) {
      setError(v.message);
      return;
    }
    startTransition(async () => {
      const client = createBrowserSupabase();
      const onProgress = (x: number) => setProgress(Math.round(x * 100));
      const r = solution
        ? await uploadAndReplace(client, { target: "solution", parentId: assignmentId, fileId: solution.id, file: f, onProgress })
        : await uploadAndAttach(client, { target: "solution", parentId: assignmentId, file: f, onProgress });
      setProgress(null);
      if (!r.ok) setError(r.message);
      else router.refresh();
    });
  }

  return (
    <div>
      <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Solution</h2>
      {solution ? (
        <p className="mt-2 flex flex-wrap items-center gap-3">
          <span className={`font-mono text-sm ${breakText}`}>{solution.originalName}</span>
          <DownloadButton bucket={BUCKET.solution} objectPath={solution.objectPath} downloadName={solution.originalName} />
        </p>
      ) : (
        <p className={`mt-1 ${muted}`}>No solution uploaded yet.</p>
      )}
      <div className="mt-3">
        <Button variant="secondary" size="sm" disabled={!hydrated || pending} onClick={() => ref.current?.click()}>
          {label}
        </Button>
        <input ref={ref} type="file" accept={ACCEPT} aria-label={label} className="hidden" onChange={onPick} />
      </div>
      {progress !== null && (
        <p role="status" className="mt-2 text-sm font-semibold">
          Uploading… {progress}%
        </p>
      )}
      {error && (
        <div className="mt-2">
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        </div>
      )}
      <p className={`mt-3 text-sm ${muted}`}>
        Students see the solution once their own deadline has passed and they have submitted, been excused, or you have
        unlocked it for everyone.
      </p>
    </div>
  );
}
