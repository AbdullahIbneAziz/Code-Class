import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { UkTime } from "@/components/UkTime";
import { StudentStatusList } from "@/components/StudentStatusList";
import { UnlockSolution } from "@/components/UnlockSolution";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusTag } from "@/components/ui/StatusTag";
import { getHomeworkForTeacher, listActiveStudents } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { PHASE_KIND, PHASE_LABEL, testPhase } from "@/lib/tests/phase";
import { toUkInputParts } from "@/lib/time/uk";
import { DeleteHomework } from "../../homework/DeleteHomework";
import { HomeworkFiles } from "../../homework/HomeworkFiles";
import { HomeworkSolution } from "../../homework/HomeworkSolution";
import { HomeworkStudents } from "../../homework/HomeworkStudents";
import { TestForm } from "../TestForm";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The item's title when this user can see it (RLS decides); otherwise a generic one. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Edit class test" };
  const client = await createServerSupabase();
  const item = await getHomeworkForTeacher(client, id, "test");
  return { title: item?.title ?? "Edit class test" };
}

export default async function EditTestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ upload?: string }>;
}) {
  const { id } = await params;
  const { upload } = await searchParams;
  if (!UUID.test(id)) notFound();
  const client = await createServerSupabase();
  await connection(); // the phase and the mark gate read the clock
  const t = await getHomeworkForTeacher(client, id, "test");
  if (!t) notFound();
  const active = await listActiveStudents(client);
  const nowMs = new Date().getTime();
  const phase = testPhase(t.opensAt, t.dueAt, nowMs);

  const activeIds = new Set(active.map((s) => s.id));
  const options = [
    ...active.map((s) => ({ id: s.id, label: `${s.displayName} (${s.username})` })),
    ...t.students.filter((s) => !activeIds.has(s.studentId)).map((s) => ({ id: s.studentId, label: `${s.studentName} (inactive)` })),
  ];

  return (
    <main id="content">
      <PageHeader
        title="Edit class test"
        sub={
          <>
            Starts <UkTime at={t.opensAt} teacher /> · Ends <UkTime at={t.dueAt} teacher />
            <span className="ml-2 align-middle">
              <StatusTag kind={PHASE_KIND[phase]}>{PHASE_LABEL[phase]}</StatusTag>
            </span>
          </>
        }
      />
      <div className="flex flex-col gap-6">
        {upload === "failed" && (
          <Notice tone="error" role="alert">
            The class test was saved, but a file didn&apos;t upload. Add it again below.
          </Notice>
        )}
        <TestForm
          mode="edit"
          id={t.id}
          title={t.title}
          instructions={t.instructions ?? ""}
          maxMarks={t.maxMarks}
          visibleFrom={toUkInputParts(new Date(t.visibleFrom))}
          start={toUkInputParts(new Date(t.opensAt))}
          end={toUkInputParts(new Date(t.dueAt))}
          phase={phase}
          isVisible={t.isVisible}
        />
        <StudentStatusList
          students={t.students}
          markGate="afterOwnEnd"
          nowMs={nowMs}
          exceptions={{ assignmentId: t.id, kind: "test", overrides: t.overrides }}
        />
        <Card as="section">
          <HomeworkFiles assignmentId={t.id} files={t.files} anySubmission={t.anySubmission} />
        </Card>
        <Card as="section">
          <HomeworkSolution assignmentId={t.id} solution={t.solution} />
          <div className="mt-4 border-t-2 border-dashed border-empty">
            <UnlockSolution assignmentId={t.id} unlocked={t.solutionUnlockedForAll} />
          </div>
        </Card>
        <Card as="section">
          <HomeworkStudents assignmentId={t.id} options={options} assignedIds={t.students.map((s) => s.studentId)} />
        </Card>
        <DeleteHomework id={t.id} kind="test" />
      </div>
    </main>
  );
}
