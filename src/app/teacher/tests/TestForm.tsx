"use client";

import { createTestAction, updateTestAction } from "@/actions/tests";
import { UkDateTimeField } from "@/components/UkDateTimeField";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import type { UkZone } from "@/lib/time/uk";
import {
  FormStatus,
  QuestionFilesInput,
  StudentsFieldset,
  useAssignmentForm,
} from "../assignment-form";
import { inputClass as input } from "@/lib/ui/styles";

type Parts = { date: string; time: string; zone: UkZone };

export type CreateProps = {
  mode: "create";
  students: { id: string; displayName: string; username: string }[];
};
export type EditProps = {
  mode: "edit";
  id: string;
  title: string;
  instructions: string;
  maxMarks: number;
  visibleFrom: Parts;
  start: Parts;
  end: Parts;
  phase: "upcoming" | "running" | "finished";
  isVisible: boolean;
};

export function TestForm(props: CreateProps | EditProps) {
  const create = props.mode === "create";
  const { onSubmit, pending, hydrated, zone, message, fileError, progress, saved } = useAssignmentForm({
    create,
    createAction: createTestAction,
    updateAction: updateTestAction,
    basePath: "/teacher/tests",
  });
  const edit = props.mode === "edit" ? props : null;

  // Edit-mode locks mirror update_assignment: a disabled field is not sent, and null means unchanged.
  const phase = edit?.phase;
  const showLocked = !!edit && (phase !== "upcoming" || edit.isVisible);
  const showHint =
    phase === "finished"
      ? "Locked: the test has finished."
      : phase === "running"
        ? "Locked: the test has started."
        : edit?.isVisible
          ? "Locked: students can already see this."
          : undefined;
  const startLocked = phase === "running" || phase === "finished";
  const endLocked = phase === "finished";

  return (
    <Card as="section">
      <form onSubmit={onSubmit} aria-label={create ? "New class test" : "Edit class test"} className="flex flex-col gap-5">
        {edit && <input type="hidden" name="id" value={edit.id} />}
        <Field id="test-title" label="Title">
          <input id="test-title" name="title" required maxLength={200} defaultValue={edit?.title} className={`${input} w-full`} autoComplete="off" />
        </Field>
        <Field id="test-instructions" label="Instructions">
          <textarea id="test-instructions" name="instructions" rows={4} defaultValue={edit?.instructions} className={`${input} w-full`} />
        </Field>
        <Field id="test-max" label="Maximum mark">
          <input
            id="test-max"
            name="maxMarks"
            type="number"
            min="0.01"
            step="any"
            required
            defaultValue={edit ? edit.maxMarks : 10}
            className={`${input} w-32`}
          />
        </Field>
        <UkDateTimeField
          name="visibleFrom"
          label={create ? "Show from (leave blank to announce now)" : "Show from"}
          optional={create}
          defaultValue={edit?.visibleFrom}
          disabled={showLocked}
          hint={showLocked ? showHint : undefined}
          needsZoneChoice={zone.includes("visibleFrom")}
        />
        <UkDateTimeField
          name="start"
          label="Start"
          defaultValue={edit?.start}
          disabled={startLocked}
          hint={startLocked ? showHint : undefined}
          needsZoneChoice={zone.includes("start")}
        />
        <UkDateTimeField
          name="end"
          label="End"
          defaultValue={edit?.end}
          disabled={endLocked}
          hint={endLocked ? showHint : phase === "running" ? "You can only extend the end time while the test is running." : undefined}
          needsZoneChoice={zone.includes("end")}
        />
        {props.mode === "create" && <StudentsFieldset students={props.students} />}
        {create && <QuestionFilesInput />}
        <div>
          <Button type="submit" disabled={!hydrated || pending}>
            {create ? "Create class test" : "Save changes"}
          </Button>
        </div>
        <FormStatus progress={progress} saved={saved} message={message} fileError={fileError} />
      </form>
    </Card>
  );
}
