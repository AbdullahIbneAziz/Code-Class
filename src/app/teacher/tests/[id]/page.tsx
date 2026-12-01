import { notFound } from "next/navigation";
import { connection } from "next/server";
import { UkTime } from "@/components/UkTime";
import { MarkForm } from "@/components/MarkForm";
import { UnlockSolution } from "@/components/UnlockSolution";
import { getHomeworkForTeacher, listActiveStudents } from "@/lib/homework/queries";
import { hasPassed, itemLabel } from "@/lib/homework/status";
import { createServerSupabase } from "@/lib/supabase/server";
import { testPhase } from "@/lib/tests/phase";
import { toUkInputParts } from "@/lib/time/uk";
import { DeleteHomework } from "../../homework/DeleteHomework";
import { HomeworkFiles } from "../../homework/HomeworkFiles";
import { HomeworkSolution } from "../../homework/HomeworkSolution";
import { HomeworkStudents } from "../../homework/HomeworkStudents";
import { TestForm } from "../TestForm";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHASE = { upcoming: "Upcoming", running: "Running", finished: "Finished" } as const;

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
  const phase = testPhase(t.opensAt, t.dueAt, new Date().getTime());

  const activeIds = new Set(active.map((s) => s.id));
  const options = [
    ...active.map((s) => ({ id: s.id, label: `${s.displayName} (${s.username})` })),
    ...t.students.filter((s) => !activeIds.has(s.studentId)).map((s) => ({ id: s.studentId, label: `${s.studentName} (inactive)` })),
  ];

  return (
    <main>
      <h1 className="text-2xl font-semibold">Edit class test</h1>
      <p className="mt-1 text-sm">
        Starts <UkTime at={t.opensAt} teacher /> · Ends <UkTime at={t.dueAt} teacher />
        <span className="ml-2 rounded bg-black/10 px-2 py-0.5 text-xs dark:bg-white/15">{PHASE[phase]}</span>
      </p>
      {upload === "failed" && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          The class test was saved, but a file didn&apos;t upload. Add it again below.
        </p>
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
      <section className="mt-8">
        <h2 className="text-lg font-semibold">Student status</h2>
        <ul className="mt-2 text-sm">
          {t.students.map((s) => (
            <li key={s.studentId} aria-label={s.studentName} className="mb-3">
              {s.studentName}
              {s.studentIsActive ? "" : " (inactive)"}: {itemLabel(s)}
              {s.submissionId && (
                <div className="mt-1">
                  <p>
                    Submitted {s.submittedAt && <UkTime at={s.submittedAt} teacher />}
                  </p>
                  {s.isMarked && s.markedAt && (
                    <p>
                      Marked <UkTime at={s.markedAt} teacher />
                    </p>
                  )}
                  {hasPassed(s.effectiveDueAt) ? <MarkForm item={s} /> : <p>Mark after the test ends.</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      <HomeworkFiles assignmentId={t.id} files={t.files} anySubmission={t.anySubmission} />
      <HomeworkSolution assignmentId={t.id} solution={t.solution} />
      <UnlockSolution assignmentId={t.id} unlocked={t.solutionUnlockedForAll} />
      <HomeworkStudents assignmentId={t.id} options={options} assignedIds={t.students.map((s) => s.studentId)} />
      <DeleteHomework id={t.id} kind="test" />
    </main>
  );
}
