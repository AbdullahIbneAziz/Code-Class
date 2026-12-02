"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setHomeworkStudentsAction } from "@/actions/homework";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { breakText } from "@/lib/ui/styles";
import { settle } from "@/lib/ui/messages";

export type StudentOption = { id: string; label: string };

export function HomeworkStudents({
  assignmentId,
  options,
  assignedIds,
}: {
  assignmentId: string;
  options: StudentOption[];
  assignedIds: string[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [ticked, setTicked] = useState<Set<string>>(new Set(assignedIds));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const r = await settle(setHomeworkStudentsAction(assignmentId, [...ticked]));
      if (!r.ok) setError(r.message);
      else {
        setSaved(true);
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={onSubmit} aria-label="Students" className="flex flex-col gap-3">
      <fieldset className="flex flex-col">
        <legend className="mb-1 font-display text-xl font-extrabold tracking-[-0.02em]">Students</legend>
        {options.map((o) => (
          <label key={o.id} className={`flex min-h-11 items-center gap-3 ${breakText}`}>
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-brand"
              checked={ticked.has(o.id)}
              onChange={(e) => {
                const next = new Set(ticked);
                if (e.target.checked) next.add(o.id);
                else next.delete(o.id);
                setTicked(next);
                setSaved(false);
              }}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </fieldset>
      <div>
        <Button type="submit" variant="secondary" size="sm" disabled={pending}>
          Save students
        </Button>
      </div>
      {saved && (
        <Notice tone="ok" role="status">
          Students saved.
        </Notice>
      )}
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
    </form>
  );
}
