"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setExceptionAction } from "@/actions/exceptions";
import { UkDateTimeField } from "@/components/UkDateTimeField";
import type { ExceptionFormState } from "@/lib/homework/types";
import { toUkInputParts } from "@/lib/time/uk";
import { useHydrated } from "@/lib/ui/useHydrated";
import { alertError, buttonClass, muted } from "@/lib/ui/styles";

const parts = (iso: string | null) => (iso ? toUkInputParts(new Date(iso)) : undefined);

/**
 * One student's exception on a homework (personal deadline) or a test (personal start and end), plus
 * "excused". The whole state is saved at once; a blank time means the class time. Clear removes it all.
 */
export function ExceptionForm(props: {
  assignmentId: string;
  studentId: string;
  kind: "homework" | "test";
  current: { opensOverride: string | null; dueOverride: string | null; excused: boolean };
}) {
  const { current } = props;
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  const clearRef = useRef(false);
  const [state, setState] = useState<ExceptionFormState>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    // Not FormData(form, submitter): older Safari lacks it, so the Clear button is read from its own flag.
    fd.set("clear", clearRef.current ? "1" : "");
    clearRef.current = false;
    startTransition(async () => {
      const r = await setExceptionAction(fd);
      setState(r);
      if (r?.ok) router.refresh();
    });
  }

  const zone: string[] = state && !state.ok ? (state.zoneChoice ?? []) : [];
  const refusal = state && !state.ok && zone.length === 0 ? state.message : null;
  // Remounting on a changed saved state resets the uncontrolled fields (after Clear, or a re-save).
  const formKey = `${current.opensOverride}|${current.dueOverride}|${current.excused}`;
  return (
    <details className="mt-1">
      <summary className="cursor-pointer">Exception…</summary>
      <form key={formKey} onSubmit={onSubmit} className="mt-2 flex flex-col gap-3">
        <input type="hidden" name="assignmentId" value={props.assignmentId} />
        <input type="hidden" name="studentId" value={props.studentId} />
        <input type="hidden" name="kind" value={props.kind} />
        {props.kind === "test" ? (
          <>
            <UkDateTimeField
              name="start"
              label="Personal start"
              optional
              defaultValue={parts(current.opensOverride)}
              needsZoneChoice={zone.includes("start")}
            />
            <UkDateTimeField
              name="end"
              label="Personal end"
              optional
              defaultValue={parts(current.dueOverride)}
              needsZoneChoice={zone.includes("end")}
            />
          </>
        ) : (
          <UkDateTimeField
            name="due"
            label="Personal deadline"
            optional
            defaultValue={parts(current.dueOverride)}
            needsZoneChoice={zone.includes("due")}
          />
        )}
        <p className={`text-sm ${muted}`}>Leave a time blank to use the class time.</p>
        <label className="text-sm">
          <input type="checkbox" name="excused" defaultChecked={current.excused} /> Excused (doesn&apos;t count)
        </label>
        <div className="flex gap-2">
          <button type="submit" onClick={() => (clearRef.current = false)} disabled={!hydrated || pending} className={buttonClass}>
            Save exception
          </button>
          <button type="submit" onClick={() => (clearRef.current = true)} formNoValidate disabled={!hydrated || pending} className={buttonClass}>
            Clear exception
          </button>
        </div>
        {state?.ok && (
          <p role="status" className="text-sm">
            {state.message}
          </p>
        )}
        {refusal && (
          <p role="alert" className={`text-sm ${alertError}`}>
            {refusal}
          </p>
        )}
      </form>
    </details>
  );
}
