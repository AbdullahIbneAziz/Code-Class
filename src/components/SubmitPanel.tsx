"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { useHydrated } from "@/lib/ui/useHydrated";
import { handedInAction } from "@/actions/submissions";
import { DownloadButton } from "@/components/DownloadButton";
import { UkTime } from "@/components/UkTime";
import { uploadAndFinalize } from "@/lib/files/submit";
import { BUCKET } from "@/lib/files/rules";
import { statusLabel } from "@/lib/homework/status";
import type { StudentItem } from "@/lib/homework/types";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import { muted, breakText, monoText, sectionTitle } from "@/lib/ui/styles";

/**
 * `deadlinePassed` (and, for tests, `opened`) are computed on the server at request time. They only
 * hide the input after a refresh; the database is what actually refuses a late or early upload.
 * For a test the window is the only rule: replacing is allowed from the start until the end.
 */
export function SubmitPanel({
  item,
  deadlinePassed = false,
  opened = true,
}: {
  /** Everything but the instructions: this is a client component, so its props reach the browser. */
  item: Omit<StudentItem, "instructions">;
  deadlinePassed?: boolean;
  opened?: boolean;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, startTransition] = useTransition();

  const isTest = item.kind === "test";
  const onTimeLocked = !isTest && item.hasSubmission && !item.isLate && deadlinePassed;
  const lateLocked = !isTest && item.hasSubmission && item.isLate && deadlinePassed;
  const notOpen = isTest && !opened;
  const closed = isTest && opened && deadlinePassed;
  const locked = item.isMarked || onTimeLocked || lateLocked || notOpen || closed;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Read from the input itself so a file chosen before hydration is not lost.
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setError("Choose a file first.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const r = await uploadAndFinalize(createBrowserSupabase(), {
        assignmentId: item.assignmentId,
        studentId: item.studentId,
        file,
        onProgress: setProgress,
      });
      setProgress(null);
      if (!r.ok) {
        setError(r.message); // the chosen file stays selected
        router.refresh(); // the refusal may mean the item changed (e.g. just marked)
        return;
      }
      if (inputRef.current) inputRef.current.value = "";
      try {
        await handedInAction(); // refreshes this page and every other cached student page (home, lists)
      } catch {
        router.refresh(); // at least this page
      }
    });
  }

  return (
    <section className="mt-8" aria-labelledby="your-work">
      <h2 id="your-work" className={sectionTitle}>
        Your work
      </h2>
      <Card className="mt-3">
        {item.hasSubmission && item.submittedAt && item.submissionPath && item.submissionName && (
          <Notice tone="ok" role="status">
            <div className="text-sm">
              <p>
                Submitted <UkTime at={item.submittedAt} />
              </p>
              <p>{statusLabel(item)}</p>
              <p className="mt-1 flex flex-wrap items-center gap-3">
                <span className={`min-w-0 ${monoText} ${breakText}`}>{item.submissionName}</span>
                <DownloadButton bucket={BUCKET.submission} objectPath={item.submissionPath} downloadName={item.submissionName} />
              </p>
              {!locked && (
                <p className="mt-1 text-muted">
                  {isTest ? "You can replace your file until the test ends." : "You can replace your file until your teacher marks it."}
                </p>
              )}
            </div>
          </Notice>
        )}
        <div className={item.hasSubmission ? "mt-3" : ""}>
          {item.isExcused ? (
            <p className="text-sm">{`You've been excused from this ${isTest ? "test" : "homework"}. It doesn't count.`}</p>
          ) : item.isMarked ? (
            <p className="text-sm">Marked. Your file is locked.</p>
          ) : notOpen ? (
            <p className="text-sm">Uploads open when the test starts.</p>
          ) : closed ? (
            <Notice tone="warn">
              <p className="text-sm">This test has closed.</p>
            </Notice>
          ) : onTimeLocked ? (
            <p className="text-sm">Your on-time submission is locked because the deadline has passed.</p>
          ) : lateLocked ? (
            <p className="text-sm">Your late submission is locked because the deadline has passed.</p>
          ) : (
            <form onSubmit={onSubmit} className="flex flex-col gap-3">
              <p className={`font-mono text-xs font-bold uppercase tracking-wider ${muted}`}>Hand it in</p>
              <label className="text-sm font-semibold" htmlFor="submission-file">
                Choose your notebook (.ipynb or .py)
              </label>
              <input
                id="submission-file"
                ref={inputRef}
                type="file"
                className="min-h-11 w-full rounded-xl border-2 border-dashed border-outline bg-surface p-2 text-sm text-ink file:mr-3 file:min-h-8 file:rounded-lg file:border-2 file:border-outline file:bg-sun-soft file:px-3 file:font-bold file:text-ink"
                onChange={() => {
                  setError(null);
                }}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={!hydrated || busy}>
                  {busy ? "Uploading…" : "Upload"}
                </Button>
                {busy && progress !== null && progress < 1 && (
                  <span role="status" className={`${monoText} font-bold`}>
                    {Math.round(progress * 100)}%
                  </span>
                )}
              </div>
            </form>
          )}
        </div>
        {error && (
          <div className="mt-3">
            <Notice tone="error" role="alert">
              <span className={`text-sm ${breakText}`}>{error}</span>
            </Notice>
          </div>
        )}
      </Card>
    </section>
  );
}
