"use client";

import { useRef, useState, useTransition } from "react";
import { useHydrated } from "@/lib/ui/useHydrated";
import { useRouter } from "next/navigation";
import { DownloadButton } from "@/components/DownloadButton";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { uploadAndAttach, uploadAndReplace } from "@/lib/files/attach";
import type { FileRow } from "@/lib/files/types";
import { ALLOWED_EXT, BUCKET, validateFile } from "@/lib/files/rules";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { muted, breakText } from "@/lib/ui/styles";

const ACCEPT = ALLOWED_EXT.question.map((e) => "." + e).join(",");

function FileItem({ assignmentId, file }: { assignmentId: string; file: FileRow }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const f = el.files?.[0];
    el.value = "";
    if (!f) return;
    setError(null);
    const v = validateFile(f, "question");
    if (!v.ok) {
      setError(v.message);
      return;
    }
    startTransition(async () => {
      const r = await uploadAndReplace(createBrowserSupabase(), {
        target: "question",
        parentId: assignmentId,
        fileId: file.id,
        file: f,
        onProgress: (x) => setProgress(Math.round(x * 100)),
      });
      setProgress(null);
      if (!r.ok) setError(r.message);
      else router.refresh();
    });
  }

  return (
    <li className="rounded-[14px] border-2 border-outline bg-page p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`min-w-0 flex-1 font-mono text-sm ${breakText}`}>{file.originalName}</span>
        <DownloadButton bucket={BUCKET.question} objectPath={file.objectPath} downloadName={file.originalName} />
        <Button variant="secondary" size="sm" disabled={!hydrated || pending} onClick={() => ref.current?.click()}>
          Replace
        </Button>
      </div>
      <input
        ref={ref}
        type="file"
        accept={ACCEPT}
        aria-label={`Replacement for ${file.originalName}`}
        className="hidden"
        onChange={onPick}
      />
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
    </li>
  );
}

export function HomeworkFiles({
  assignmentId,
  files,
  anySubmission,
}: {
  assignmentId: string;
  files: FileRow[];
  anySubmission: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const addRef = useRef<HTMLInputElement>(null);

  function onAdd(e: React.ChangeEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const picked = Array.from(el.files ?? []);
    el.value = "";
    if (!picked.length) return;
    setError(null);
    for (const f of picked) {
      const v = validateFile(f, "question");
      if (!v.ok) {
        setError(`${f.name}: ${v.message}`);
        return;
      }
    }
    startTransition(async () => {
      const client = createBrowserSupabase();
      for (const f of picked) {
        const r = await uploadAndAttach(client, { target: "question", parentId: assignmentId, file: f });
        if (!r.ok) {
          setError(`${f.name}: ${r.message}`);
          break;
        }
      }
      router.refresh();
    });
  }

  return (
    <div>
      <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Question files</h2>
      {files.length === 0 && <p className={`mt-1 ${muted}`}>No question files yet.</p>}
      {files.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {files.map((f) => (
            <FileItem key={f.id} assignmentId={assignmentId} file={f} />
          ))}
        </ul>
      )}
      {anySubmission && files.length > 0 && (
        <p className={`mt-3 text-sm ${muted}`}>
          Students who already downloaded the old file won&apos;t see the change. Tell them in class.
        </p>
      )}
      <div className="mt-3">
        <Button variant="secondary" size="sm" disabled={!hydrated || pending} onClick={() => addRef.current?.click()}>
          Add question file
        </Button>
        <input
          ref={addRef}
          type="file"
          multiple
          accept={ACCEPT}
          aria-label="Add question file"
          className="hidden"
          onChange={onAdd}
        />
      </div>
      {error && (
        <div className="mt-3">
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        </div>
      )}
    </div>
  );
}
