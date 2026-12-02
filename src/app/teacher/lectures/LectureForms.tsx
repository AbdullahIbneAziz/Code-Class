"use client";

import { useRef, useState, useTransition } from "react";
import { useHydrated } from "@/lib/ui/useHydrated";
import { useRouter } from "next/navigation";
import {
  createLectureAction,
  deleteLectureAction,
  updateLectureAction,
} from "@/actions/lectures";
import { DownloadButton } from "@/components/DownloadButton";
import { UkTime } from "@/components/UkTime";
import { uploadAndAttach, uploadAndReplace } from "@/lib/files/attach";
import { ALLOWED_EXT, BUCKET, validateFile } from "@/lib/files/rules";
import type { Lecture } from "@/lib/lectures/queries";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { inputClass as input, breakText, muted } from "@/lib/ui/styles";
import { settle } from "@/lib/ui/messages";

const ACCEPT = ALLOWED_EXT.lecture.map((e) => "." + e).join(",");

function Err({ message }: { message: string | null }) {
  return message ? (
    <div className="mt-3">
      <Notice tone="error" role="alert">
        {message}
      </Notice>
    </div>
  ) : null;
}

function Progress({ progress }: { progress: { name: string; pct: number } | null }) {
  return progress ? (
    <p role="status" className={`mt-3 text-sm font-semibold ${breakText}`}>
      Uploading {progress.name}… {progress.pct}%
    </p>
  ) : null;
}

export function UploadLectureForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ name: string; pct: number } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const title = String(fd.get("title") ?? "");
    const description = String(fd.get("description") ?? "");
    const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.name !== "");
    setError(null);
    setNotes([]);
    // Refuse bad files before anything is created or uploaded.
    for (const f of files) {
      const v = validateFile(f, "lecture");
      if (!v.ok) {
        setError(`${f.name}: ${v.message}`);
        return;
      }
    }
    startTransition(async () => {
      const created = await settle(createLectureAction({ title, description }));
      if (!created.ok) {
        setError(created.message);
        return;
      }
      const client = createBrowserSupabase();
      const failed: string[] = [];
      for (const f of files) {
        setProgress({ name: f.name, pct: 0 });
        const r = await settle(uploadAndAttach(client, {
          target: "lecture",
          parentId: created.id,
          file: f,
          onProgress: (x) => setProgress({ name: f.name, pct: Math.round(x * 100) }),
        }));
        if (!r.ok) failed.push(`The lecture was saved, but ${f.name} didn't upload. Add it again below. (${r.message})`);
      }
      setProgress(null);
      setNotes(failed);
      if (failed.length === 0) form.reset();
      router.refresh();
    });
  }

  return (
    <Card as="section">
      <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Upload lecture</h2>
      <form ref={formRef} onSubmit={onSubmit} aria-label="Upload lecture" className="mt-4 flex flex-col gap-4">
        <Field id="lecture-title" label="Title">
          <input id="lecture-title" name="title" required maxLength={200} className={`${input} w-full`} autoComplete="off" />
        </Field>
        <Field id="lecture-description" label="Description (optional)">
          <textarea id="lecture-description" name="description" rows={2} className={`${input} w-full`} />
        </Field>
        <Field id="lecture-files" label="Files">
          <input id="lecture-files" name="files" type="file" multiple accept={ACCEPT} className={`${input} w-full py-2`} />
        </Field>
        <div>
          <Button type="submit" disabled={!hydrated || pending}>
            Upload lecture
          </Button>
        </div>
        <Progress progress={progress} />
        <Err message={error} />
        {notes.map((n) => (
          <Notice key={n} tone="error" role="alert">
            {n}
          </Notice>
        ))}
      </form>
    </Card>
  );
}

function FileRowView({ lectureId, file }: { lectureId: string; file: Lecture["files"][number] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ name: string; pct: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const f = el.files?.[0];
    el.value = "";
    if (!f) return;
    setError(null);
    const v = validateFile(f, "lecture");
    if (!v.ok) {
      setError(v.message);
      return;
    }
    startTransition(async () => {
      const r = await settle(uploadAndReplace(createBrowserSupabase(), {
        target: "lecture",
        parentId: lectureId,
        fileId: file.id,
        file: f,
        onProgress: (x) => setProgress({ name: f.name, pct: Math.round(x * 100) }),
      }));
      setProgress(null);
      if (!r.ok) setError(r.message);
      else router.refresh();
    });
  }

  return (
    <li className="rounded-[14px] border-2 border-outline bg-page p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`min-w-0 flex-1 font-mono text-sm ${breakText}`}>{file.originalName}</span>
        <DownloadButton bucket={BUCKET.lecture} objectPath={file.objectPath} downloadName={file.originalName} />
        <Button variant="secondary" size="sm" disabled={!hydrated || pending} onClick={() => inputRef.current?.click()}>
          Replace
        </Button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        aria-label={`Replacement for ${file.originalName}`}
        className="hidden"
        onChange={onPick}
      />
      <Progress progress={progress} />
      <Err message={error} />
    </li>
  );
}

export function LectureCard({ lecture }: { lecture: Lecture }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ name: string; pct: number } | null>(null);
  const addRef = useRef<HTMLInputElement>(null);

  function onAdd(e: React.ChangeEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const files = Array.from(el.files ?? []);
    el.value = "";
    if (!files.length) return;
    setError(null);
    for (const f of files) {
      const v = validateFile(f, "lecture");
      if (!v.ok) {
        setError(`${f.name}: ${v.message}`);
        return;
      }
    }
    startTransition(async () => {
      const client = createBrowserSupabase();
      for (const f of files) {
        const r = await settle(uploadAndAttach(client, {
          target: "lecture",
          parentId: lecture.id,
          file: f,
          onProgress: (x) => setProgress({ name: f.name, pct: Math.round(x * 100) }),
        }));
        if (!r.ok) {
          setError(`${f.name}: ${r.message}`);
          break;
        }
      }
      setProgress(null);
      router.refresh();
    });
  }

  function onEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    startTransition(async () => {
      const r = await settle(updateLectureAction({
        id: lecture.id,
        title: String(fd.get("title") ?? ""),
        description: String(fd.get("description") ?? ""),
      }));
      if (!r.ok) setError(r.message);
      else {
        setEditing(false);
        router.refresh();
      }
    });
  }

  function onDelete() {
    setError(null);
    startTransition(async () => {
      const r = await settle(deleteLectureAction(lecture.id));
      if (!r.ok) {
        setError(r.message);
        setConfirming(false);
      } else router.refresh();
    });
  }

  return (
    <Card as="article" aria-label={lecture.title}>
      {editing ? (
        <form onSubmit={onEdit} className="flex flex-col gap-4">
          <Field id={`edit-title-${lecture.id}`} label="Title">
            <input id={`edit-title-${lecture.id}`} name="title" required maxLength={200} defaultValue={lecture.title} className={`${input} w-full`} />
          </Field>
          <Field id={`edit-description-${lecture.id}`} label="Description (optional)">
            <textarea
              id={`edit-description-${lecture.id}`}
              name="description"
              rows={2}
              defaultValue={lecture.description ?? ""}
              className={`${input} w-full`}
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="sm" disabled={!hydrated || pending}>
              Save
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <h2 className={`font-display text-xl font-extrabold tracking-[-0.02em] ${breakText}`}>{lecture.title}</h2>
          {lecture.description && <p className={`mt-1 whitespace-pre-wrap ${breakText}`}>{lecture.description}</p>}
          <p className={`mt-1 text-sm ${muted}`}>
            <UkTime at={lecture.createdAt} teacher />
          </p>
        </>
      )}
      {lecture.files.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {lecture.files.map((f) => (
            <FileRowView key={f.id} lectureId={lecture.id} file={f} />
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" disabled={!hydrated || pending} onClick={() => addRef.current?.click()}>
          Add file
        </Button>
        <input
          ref={addRef}
          type="file"
          multiple
          accept={ACCEPT}
          aria-label={`Add files to ${lecture.title}`}
          className="hidden"
          onChange={onAdd}
        />
        {!editing && (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            Edit
          </Button>
        )}
        {confirming ? (
          <>
            <Button variant="danger" size="sm" disabled={!hydrated || pending} onClick={onDelete}>
              Confirm delete
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
            Delete lecture
          </Button>
        )}
      </div>
      <Progress progress={progress} />
      <Err message={error} />
    </Card>
  );
}
