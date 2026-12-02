"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveMarkAction } from "@/actions/marking";
import { DownloadButton } from "@/components/DownloadButton";
import type { StudentItem } from "@/lib/homework/types";
import { formatMark } from "@/lib/marking/format";
import { useHydrated } from "@/lib/ui/useHydrated";
import { Button } from "@/components/ui/Button";
import { alertError, inputClass } from "@/lib/ui/styles";
import { settle } from "@/lib/ui/messages";

const field = inputClass;

export function MarkForm({ item }: { item: StudentItem }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  const [mark, setMark] = useState(item.isMarked && item.mark !== null ? String(item.mark) : "");
  const [feedback, setFeedback] = useState(item.feedback ?? "");
  const [error, setError] = useState<string | null>(null);
  const [revisionError, setRevisionError] = useState(false);
  const [saved, setSaved] = useState(false);
  const errorId = useId();
  // Decision 6: fixed at mount; moved to the revision of the file being downloaded (same render as objectPath).
  const expected = useRef<number>(item.revision ?? 0);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item.submissionId) return;
    setError(null);
    setRevisionError(false);
    setSaved(false);
    startTransition(async () => {
      const r = await settle(saveMarkAction({
        submissionId: item.submissionId!,
        assignmentId: item.assignmentId,
        expectedRevision: expected.current,
        mark,
        feedback,
      }));
      if (r.ok) {
        setSaved(true);
        router.refresh();
      } else {
        setError(r.message);
        if ("code" in r && r.code === "revision") {
          setRevisionError(true);
          router.refresh();
        }
      }
    });
  }

  const max = formatMark(item.maxMarks);
  const markInvalid = Boolean(error) && !revisionError && /mark/i.test(error ?? "");
  const markLabel = `Mark for ${item.studentName} out of ${max}`;
  return (
    <form noValidate data-revision={item.revision ?? ""} onSubmit={onSubmit} className="mt-4 flex flex-col gap-3 border-t-2 border-dashed border-empty pt-4">
      {item.submissionPath && item.submissionName && (
        <div>
          <DownloadButton
            bucket="submissions"
            objectPath={item.submissionPath}
            downloadName={item.submissionName}
            onDownload={() => {
              expected.current = item.revision ?? 0;
            }}
          />
        </div>
      )}
      <div className="flex items-center gap-2">
        <input
          type="number"
          step="any"
          aria-label={markLabel}
          aria-invalid={markInvalid || undefined}
          aria-describedby={markInvalid ? errorId : undefined}
          className={`${field} w-32 font-mono text-2xl font-bold`}
          value={mark}
          onChange={(e) => setMark(e.target.value)}
        />
        <span className="font-mono text-lg font-semibold text-muted">/ {max}</span>
      </div>
      <textarea
        aria-label={`Comment for ${item.studentName}`}
        placeholder="comment…"
        rows={3}
        className={`${field} w-full`}
        value={feedback}
        onChange={(e) => setFeedback(e.target.value)}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={!hydrated || pending}>
          {item.isMarked ? "Update mark" : "Save"}
        </Button>
        {saved && !error && (
          <p role="status" className="text-sm font-semibold text-ok-text">
            Saved.
          </p>
        )}
        {error && (
          <p
            id={errorId}
            role="alert"
            className={`rounded-xl border-2 border-danger bg-danger-soft px-3 py-2 text-sm font-semibold ${alertError}`}
          >
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
