"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setExceptionAction } from "@/actions/exceptions";
import { UkDateTimeField } from "@/components/UkDateTimeField";
import type { ExceptionFormState } from "@/lib/homework/types";
import { toUkInputParts } from "@/lib/time/uk";
import { useHydrated } from "@/lib/ui/useHydrated";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { muted } from "@/lib/ui/styles";
import { GENERIC_ERROR } from "@/lib/ui/messages";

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
      let r: ExceptionFormState;
      try {
        r = await setExceptionAction(fd);
      } catch {
        r = { ok: false, message: GENERIC_ERROR };
      }
      setState(r);
      if (r?.ok) router.refresh();
    });
  }

  const zone: string[] = state && !state.ok ? (state.zoneChoice ?? []) : [];
  const refusal = state && !state.ok && zone.length === 0 ? state.message : null;
  // Remounting on a changed saved state resets the uncontrolled fields (after Clear, or a re-save).
  const formKey = `${current.opensOverride}|${current.dueOverride}|${current.excused}`;
  return (
    <details className="mt-2">
      <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-link underline underline-offset-2">
        Exception…
      </summary>
      <form
        key={formKey}
        onSubmit={onSubmit}
        className="mt-2 flex flex-col gap-4 rounded-[14px] border-2 border-outline bg-surface p-3"
      >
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
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="excused" defaultChecked={current.excused} className="size-5 shrink-0 accent-brand" />
          <span>Excused (doesn&apos;t count)</span>
        </label>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="sm" onClick={() => (clearRef.current = false)} disabled={!hydrated || pending}>
            Save exception
          </Button>
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            onClick={() => (clearRef.current = true)}
            formNoValidate
            disabled={!hydrated || pending}
          >
            Clear exception
          </Button>
        </div>
        {state?.ok && (
          <Notice tone="ok" role="status">
            {state.message}
          </Notice>
        )}
        {refusal && (
          <Notice tone="error" role="alert">
            {refusal}
          </Notice>
        )}
      </form>
    </details>
  );
}
