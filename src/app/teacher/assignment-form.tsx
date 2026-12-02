"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { uploadAndAttach } from "@/lib/files/attach";
import { ALLOWED_EXT, validateFile } from "@/lib/files/rules";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { useHydrated } from "@/lib/ui/useHydrated";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { breakText, inputClass, muted } from "@/lib/ui/styles";
import { GENERIC_ERROR, settle } from "@/lib/ui/messages";

/** What both the homework and the class-test actions return. */
export type AssignmentFormState =
  | { ok: true; id: string }
  | { ok: false; message: string; zoneChoice?: string[] }
  | null;

const ACCEPT = ALLOWED_EXT.question.map((e) => "." + e).join(",");

/** Submit flow shared by HomeworkForm and TestForm: validate files, run the action, upload after create, then go to `${basePath}/{id}`. */
export function useAssignmentForm<S extends AssignmentFormState>(o: {
  create: boolean;
  createAction: (fd: FormData) => Promise<S>;
  updateAction: (fd: FormData) => Promise<S>;
  basePath: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [state, setState] = useState<S | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.name !== "");
    fd.delete("files"); // file bytes go straight to Storage, never through the server action
    setFileError(null);
    setSaved(false);
    for (const f of files) {
      const v = validateFile(f, "question");
      if (!v.ok) {
        setFileError(`${f.name}: ${v.message}`);
        return;
      }
    }
    startTransition(async () => {
      let r: S;
      try {
        r = await (o.create ? o.createAction(fd) : o.updateAction(fd));
      } catch {
        setState({ ok: false, message: GENERIC_ERROR } as S);
        return;
      }
      setState(r);
      if (!r || !r.ok) return;
      if (!o.create) {
        setSaved(true);
        router.refresh();
        return;
      }
      const client = createBrowserSupabase();
      let failed = false;
      for (const f of files) {
        setProgress(`Uploading ${f.name}…`);
        const up = await settle(uploadAndAttach(client, { target: "question", parentId: r.id, file: f }));
        if (!up.ok) failed = true;
      }
      setProgress(null);
      router.push(`${o.basePath}/${r.id}${failed ? "?upload=failed" : ""}`);
    });
  }

  const zone = state && !state.ok ? (state.zoneChoice ?? []) : [];
  const message = state && !state.ok && zone.length === 0 ? state.message : null;
  return { onSubmit, pending, hydrated, zone, message, fileError, progress, saved };
}

export function StudentsFieldset({ students }: { students: { id: string; displayName: string; username: string }[] }) {
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1 font-semibold text-ink">Students</legend>
      {students.length === 0 && <p className={muted}>There are no active students yet.</p>}
      {students.map((s) => (
        <label key={s.id} className={`flex min-h-11 items-center gap-3 ${breakText}`}>
          <input type="checkbox" name="studentIds" value={s.id} defaultChecked className="size-5 shrink-0 accent-brand" />
          <span>
            {s.displayName} ({s.username})
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function QuestionFilesInput() {
  return (
    <Field id="question-files" label="Question files">
      <input id="question-files" name="files" type="file" multiple accept={ACCEPT} className={`${inputClass} w-full py-2`} />
    </Field>
  );
}

export function FormStatus(p: { progress: string | null; saved: boolean; message: string | null; fileError: string | null }) {
  return (
    <>
      {p.progress && (
        <p role="status" className="text-sm font-semibold">
          {p.progress}
        </p>
      )}
      {p.saved && (
        <Notice tone="ok" role="status">
          Changes saved.
        </Notice>
      )}
      {(p.message || p.fileError) && (
        <Notice tone="error" role="alert">
          {p.fileError ?? p.message}
        </Notice>
      )}
    </>
  );
}
