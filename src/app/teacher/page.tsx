import Link from "next/link";
import { after, connection } from "next/server";
import { cleanUpFilesAction, maybeCleanUp } from "@/actions/maintenance";
import { requireTeacher } from "@/lib/accounts/guard";
import { isDueForDeletion } from "@/lib/accounts/retention";
import { CleanUpFiles } from "@/components/CleanUpFiles";
import { MarkingQueue } from "@/components/MarkingQueue";
import { UkTime } from "@/components/UkTime";
import { UnlockSolution } from "@/components/UnlockSolution";
import { listHomeworkStatus } from "@/lib/homework/queries";
import { itemLabel } from "@/lib/homework/status";
import { listMarkingQueue } from "@/lib/marking/queries";
import { formatPct } from "@/lib/progress/format";
import { listStudentsAtAGlance } from "@/lib/progress/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { lastBackupView } from "@/lib/maintenance/last-backup";
import { lastSeenLabel } from "@/lib/time/uk";
import {
  alertError,
  alertWarn,
  breakText,
  buttonBase as button,
  cardClass,
  linkButton,
  muted,
  noticeDanger,
} from "@/lib/ui/styles";

const cell = "px-2 py-1 text-left";

export default async function TeacherHome() {
  const client = await createServerSupabase();
  await connection();
  const now = new Date();
  const [queue, glance, homework, deactivated, lastCleanup, lastBackup, isTeacher] = await Promise.all([
    listMarkingQueue(client),
    listStudentsAtAGlance(client),
    listHomeworkStatus(client, 5, now),
    client.from("profiles").select("deactivated_at").eq("role", "student").eq("is_active", false),
    client.from("app_meta").select("value").eq("key", "last_cleanup_at").maybeSingle(),
    client.from("app_meta").select("value").eq("key", "last_backup_at").maybeSingle(),
    requireTeacher(client).then(
      () => true,
      () => false,
    ),
  ]);
  // The layout's guard runs in parallel with this page, so check again before scheduling admin work.
  // after() runs once the response is sent; maybeCleanUp never throws.
  if (isTeacher) after(() => maybeCleanUp());
  const lastCleanupAt = (lastCleanup.data?.value as string | null | undefined) ?? null;
  const lastCleanupValid = lastCleanupAt !== null && !Number.isNaN(new Date(lastCleanupAt).getTime());
  const backup = lastBackupView((lastBackup.data?.value as string | null | undefined) ?? null, now.getTime());
  const backupClass =
    backup.level === "red"
      ? `${noticeDanger} p-2 ${alertError}`
      : backup.level === "amber"
        ? `rounded border p-2 ${alertWarn}`
        : muted;
  const dueCount = (deactivated.data ?? []).filter((r) =>
    isDueForDeletion(r.deactivated_at as string | null, now.getTime()),
  ).length;

  return (
    <main>
      <h1 className="text-2xl font-semibold">Teacher dashboard</h1>
      <p className="mt-3">
        <Link href="/teacher/lectures" className={button}>
          + Upload lecture
        </Link>
      </p>
      <p className="mt-3">
        <Link href="/teacher/homework/new" className={button}>
          + New homework
        </Link>
      </p>
      <p className="mt-3">
        <Link href="/teacher/tests/new" className={button}>
          + New class test
        </Link>
      </p>
      <p className="mt-3">
        <Link href="/teacher/students" className={linkButton}>
          Students
        </Link>
      </p>
      {dueCount >= 1 && (
        <p className={`mt-3 ${noticeDanger} text-sm`} data-testid="due-notice">
          {`${dueCount} ${dueCount === 1 ? "student" : "students"} due for deletion. See Students.`}
        </p>
      )}

      <p className={`mt-3 text-sm ${backupClass}`} data-testid="last-backup" data-level={backup.level}>
        {backup.text}
      </p>

      <section className="mt-3">
        <p className="text-sm" data-testid="last-cleanup">
          {lastCleanupValid ? (
            <>
              Files last cleaned up <UkTime at={lastCleanupAt!} teacher />
            </>
          ) : (
            "Files last cleaned up: never"
          )}
        </p>
        <CleanUpFiles action={cleanUpFilesAction} />
      </section>

      <MarkingQueue items={queue} />
      <p className="mt-3">
        <Link href="/teacher/marking" className={linkButton}>
          Open marking queue
        </Link>
      </p>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Students at a glance</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {["Student", "Submitted", "Late", "Missed", "HW avg", "Test avg", "Last login"].map((h) => (
                  <th key={h} scope="col" className={cell}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {glance.map((g) => (
                <tr key={g.studentId} className="border-t border-black/10 dark:border-white/15">
                  <th scope="row" className={`${cell} font-medium ${breakText}`}>
                    {g.displayName}
                  </th>
                  <td className={cell}>{g.progress.submitted}</td>
                  <td className={cell}>{g.progress.late}</td>
                  <td className={cell}>{g.progress.missed}</td>
                  <td className={cell}>{formatPct(g.progress.hwAvgPct)}</td>
                  <td className={cell}>{formatPct(g.progress.testAvgPct)}</td>
                  <td className={cell}>{lastSeenLabel(g.lastSeenAt ? new Date(g.lastSeenAt) : null, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Homework status</h2>
        <ul className="mt-3 flex flex-col gap-4">
          {homework.map((h) => (
            <li key={h.id} className={cardClass}>
              <p className={`font-medium ${breakText}`}>
                <Link href={`/teacher/homework/${h.id}`} className="underline">
                  {h.title}
                </Link>
              </p>
              <p className="mt-1 text-sm">
                Due <UkTime at={h.dueAt} teacher />
              </p>
              <p className={`mt-1 text-sm ${breakText}`}>
                {h.students.map((s) => `${s.studentName}${s.studentIsActive ? "" : " (inactive)"}: ${itemLabel(s)}`).join(" · ")}
              </p>
              <p className="mt-1 text-sm">Solution: {h.solutionUploaded ? "uploaded" : "not uploaded"}</p>
              <UnlockSolution assignmentId={h.id} unlocked={h.solutionUnlockedForAll} />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
