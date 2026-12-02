"use client";

import { createHomeworkAction, updateHomeworkAction } from "@/actions/homework";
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
  due: Parts;
  isVisible: boolean;
};

export function HomeworkForm(props: CreateProps | EditProps) {
  const create = props.mode === "create";
  const { onSubmit, pending, hydrated, zone, message, fileError, progress, saved } = useAssignmentForm({
    create,
    createAction: createHomeworkAction,
    updateAction: updateHomeworkAction,
    basePath: "/teacher/homework",
  });
  const edit = props.mode === "edit" ? props : null;

  return (
    <Card as="section">
      <form onSubmit={onSubmit} aria-label={create ? "New homework" : "Edit homework"} className="flex flex-col gap-5">
        {edit && <input type="hidden" name="id" value={edit.id} />}
        <Field id="hw-title" label="Title">
          <input id="hw-title" name="title" required maxLength={200} defaultValue={edit?.title} className={`${input} w-full`} autoComplete="off" />
        </Field>
        <Field id="hw-instructions" label="Instructions">
          <textarea id="hw-instructions" name="instructions" rows={4} defaultValue={edit?.instructions} className={`${input} w-full`} />
        </Field>
        <Field id="hw-max" label="Maximum mark">
          <input
            id="hw-max"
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
          label={create ? "Show from (leave blank to publish now)" : "Show from"}
          optional={create}
          defaultValue={edit?.visibleFrom}
          disabled={!!edit?.isVisible}
          hint={edit?.isVisible ? "Locked: students can already see this." : undefined}
          needsZoneChoice={zone.includes("visibleFrom")}
        />
        <UkDateTimeField name="due" label="Deadline" defaultValue={edit?.due} needsZoneChoice={zone.includes("due")} />
        {props.mode === "create" && <StudentsFieldset students={props.students} />}
        {create && <QuestionFilesInput />}
        <div>
          <Button type="submit" disabled={!hydrated || pending}>
            {create ? "Create homework" : "Save changes"}
          </Button>
        </div>
        <FormStatus progress={progress} saved={saved} message={message} fileError={fileError} />
      </form>
    </Card>
  );
}
