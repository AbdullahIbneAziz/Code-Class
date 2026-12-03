import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UkTime } from "@/components/UkTime";
import { getHomeworkForTeacher, listActiveStudents } from "@/lib/homework/queries";
import { StudentStatusList } from "@/components/StudentStatusList";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { createServerSupabase } from "@/lib/supabase/server";
import { toUkInputParts } from "@/lib/time/uk";
import { DeleteHomework } from "../DeleteHomework";
import { HomeworkFiles } from "../HomeworkFiles";
import { HomeworkForm } from "../HomeworkForm";
import { HomeworkSolution } from "../HomeworkSolution";
import { HomeworkStudents } from "../HomeworkStudents";
import { UnlockSolution } from "@/components/UnlockSolution";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The item's title when this user can see it (RLS decides); otherwise a generic one. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Edit homework" };
  const client = await createServerSupabase();
  const item = await getHomeworkForTeacher(client, id);
  return { title: item?.title ?? "Edit homework" };
}

export default async function EditHomeworkPage({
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
  const hw = await getHomeworkForTeacher(client, id);
  if (!hw) notFound();
  const active = await listActiveStudents(client);

  const activeIds = new Set(active.map((s) => s.id));
  const options = [
    ...active.map((s) => ({ id: s.id, label: `${s.displayName} (${s.username})` })),
    ...hw.students.filter((s) => !activeIds.has(s.studentId)).map((s) => ({ id: s.studentId, label: `${s.studentName} (inactive)` })),
  ];

  return (
    <main id="content">
      <PageHeader
        title="Edit homework"
        sub={
          <>
            Deadline: <UkTime at={hw.dueAt} teacher />
          </>
        }
      />
      <div className="flex flex-col gap-6">
        {upload === "failed" && (
          <Notice tone="error" role="alert">
            The homework was saved, but a file didn&apos;t upload. Add it again below.
          </Notice>
        )}
        <HomeworkForm
          mode="edit"
          id={hw.id}
          title={hw.title}
          instructions={hw.instructions ?? ""}
          maxMarks={hw.maxMarks}
          visibleFrom={toUkInputParts(new Date(hw.visibleFrom))}
          due={toUkInputParts(new Date(hw.dueAt))}
          isVisible={hw.isVisible}
        />
        <StudentStatusList
          students={hw.students}
          markGate="always"
          exceptions={{ assignmentId: hw.id, kind: "homework", overrides: hw.overrides }}
        />
        <Card as="section">
          <HomeworkFiles assignmentId={hw.id} files={hw.files} anySubmission={hw.anySubmission} />
        </Card>
        <Card as="section">
          <HomeworkSolution assignmentId={hw.id} solution={hw.solution} />
          <div className="mt-4 border-t-2 border-dashed border-empty">
            <UnlockSolution assignmentId={hw.id} unlocked={hw.solutionUnlockedForAll} />
          </div>
        </Card>
        <Card as="section">
          <HomeworkStudents assignmentId={hw.id} options={options} assignedIds={hw.students.map((s) => s.studentId)} />
        </Card>
        <DeleteHomework id={hw.id} />
      </div>
    </main>
  );
}
