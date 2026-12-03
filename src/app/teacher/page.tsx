import Link from "next/link";
import { after, connection } from "next/server";
import { cleanUpFilesAction, maybeCleanUp } from "@/actions/maintenance";
import { requireTeacher } from "@/lib/accounts/guard";
import { isDueForDeletion } from "@/lib/accounts/retention";
import { CleanUpFiles } from "@/components/CleanUpFiles";
import { HomeworkStatusGrid } from "@/components/HomeworkStatusGrid";
import { MarkingQueue } from "@/components/MarkingQueue";
import { UkTime } from "@/components/UkTime";
import { UnlockSolution } from "@/components/UnlockSolution";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatTile } from "@/components/ui/StatTile";
import { toGrid } from "@/lib/homework/grid";
import { listHomeworkStatus } from "@/lib/homework/queries";
import { listMarkingQueue } from "@/lib/marking/queries";
import { formatPct } from "@/lib/progress/format";
import { listStudentsAtAGlance } from "@/lib/progress/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { lastBackupView } from "@/lib/maintenance/last-backup";
import { lastSeenLabel } from "@/lib/time/uk";
import { partOfDay, weekOfLabel } from "@/lib/ui/greeting";
import { breakText, linkButton, muted, sectionTitle } from "@/lib/ui/styles";

const cell = "px-2 py-2 text-left";

export const metadata = { title: "Dashboard" };

export default async function TeacherHome() {
  const client = await createServerSupabase();
  await connection();
  const now = new Date();
  const [queue, glance, homework, deactivated, lastCleanup, lastBackup, isTeacher, me] = await Promise.all([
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
    client.auth.getUser().then(({ data }) =>
      client
        .from("profiles")
        .select("display_name")
        .eq("id", data.user?.id ?? "")
        .maybeSingle(),
    ),
  ]);
  // A transient read error must not look like "never backed up" or hide the deletion notice:
  // throw, and the teacher error boundary offers "Try again".
  for (const r of [deactivated, lastCleanup, lastBackup, me]) {
    if (r.error) throw new Error(`Dashboard read failed: ${r.error.message}`);
  }
  // The layout's guard runs in parallel with this page, so check again before scheduling admin work.
  // after() runs once the response is sent; maybeCleanUp never throws.
  if (isTeacher) after(() => maybeCleanUp());
  const lastCleanupAt = (lastCleanup.data?.value as string | null | undefined) ?? null;
  const lastCleanupValid = lastCleanupAt !== null && !Number.isNaN(new Date(lastCleanupAt).getTime());
  const backup = lastBackupView((lastBackup.data?.value as string | null | undefined) ?? null, now.getTime());
  const dueCount = (deactivated.data ?? []).filter((r) =>
    isDueForDeletion(r.deactivated_at as string | null, now.getTime()),
  ).length;
  const grid = toGrid(homework);
  const sum = (k: "submitted" | "late" | "missed") => glance.reduce((n, g) => n + g.progress[k], 0);
  const teacherName = (me.data?.display_name as string | null | undefined) || "teacher";

  return (
    <main id="content">
      <PageHeader
        eyebrow={`Week of ${weekOfLabel(now, "Europe/London")}`}
        title={`${partOfDay(now, "Asia/Dhaka")}, ${teacherName}.`}
        highlight={queue.length >= 1 ? `${queue.length} to mark.` : "All marked."}
        actions={
          <>
            <LinkButton href="/teacher/lectures" variant="secondary">
              Upload lecture
            </LinkButton>
            <LinkButton href="/teacher/tests/new" variant="secondary">
              New class test
            </LinkButton>
            <LinkButton href="/teacher/homework/new">New homework</LinkButton>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="To mark" value={queue.length} tone="sun" href="/teacher/marking" />
        <StatTile label="Handed in" value={sum("submitted")} />
        <StatTile label="Late" value={sum("late")} />
        <StatTile label="Not handed in" value={sum("missed")} />
      </div>

      <div className="mt-6 flex flex-col gap-3">
        {dueCount >= 1 && (
          <div data-testid="due-notice">
            <Notice tone="error">{`${dueCount} ${dueCount === 1 ? "student" : "students"} due for deletion. See Students.`}</Notice>
          </div>
        )}
        <div data-testid="last-backup" data-level={backup.level}>
          {backup.level === "red" ? (
            <Notice tone="error">{backup.text}</Notice>
          ) : backup.level === "amber" ? (
            <Notice tone="warn">{backup.text}</Notice>
          ) : (
            <p className={`font-mono text-sm ${muted}`}>{backup.text}</p>
          )}
        </div>
      </div>

      <section className="mt-8">
        <h2 className={sectionTitle}>Homework status</h2>
        <p className={`mt-1 text-sm ${muted}`}>Who&apos;s keeping up</p>
        {homework.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="No homework yet.">
              <LinkButton href="/teacher/homework/new" className="mt-3">
                New homework
              </LinkButton>
            </EmptyState>
          </div>
        ) : (
          <>
            <div className="mt-3">
              <HomeworkStatusGrid grid={grid} />
            </div>
            <ul className="mt-4 flex flex-col gap-3">
              {homework.map((h) => (
                <Card as="li" key={h.id}>
                  <p className={`font-display font-bold ${breakText}`}>
                    <Link href={`/teacher/homework/${h.id}`} className="text-link underline underline-offset-2">
                      {h.title}
                    </Link>
                  </p>
                  <p className="mt-1 text-sm">
                    Due <UkTime at={h.dueAt} teacher />
                  </p>
                  <p className="mt-1 text-sm">Solution: {h.solutionUploaded ? "uploaded" : "not uploaded"}</p>
                  <UnlockSolution assignmentId={h.id} unlocked={h.solutionUnlockedForAll} />
                </Card>
              ))}
            </ul>
          </>
        )}
      </section>

      <MarkingQueue items={queue} />
      <p className="mt-3">
        <Link href="/teacher/marking" className={linkButton}>
          Open marking queue
        </Link>
      </p>

      <section className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className={sectionTitle}>Students at a glance</h2>
          <Link href="/teacher/students" className={linkButton}>
            Students
          </Link>
        </div>
        <div
          role="region"
          aria-label="Students at a glance table"
          tabIndex={0}
          className="mt-3 overflow-x-auto rounded-[14px] border-2 border-outline bg-surface"
        >
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="bg-info font-mono text-xs uppercase">
                {["Student", "Submitted", "Late", "Not handed in", "HW avg", "Test avg", "Last login"].map((h) => (
                  <th key={h} scope="col" className={cell}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {glance.map((g) => (
                <tr key={g.studentId} className="border-t-2 border-line">
                  <th scope="row" className={`${cell} font-bold ${breakText}`}>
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
    </main>
  );
}
