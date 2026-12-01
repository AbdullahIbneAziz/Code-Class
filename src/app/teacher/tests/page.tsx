import Link from "next/link";
import { connection } from "next/server";
import { UkTime } from "@/components/UkTime";
import { listHomeworkForTeacher } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { testPhase } from "@/lib/tests/phase";

const PHASE = { upcoming: "Upcoming", running: "Running", finished: "Finished" } as const;

export default async function TeacherTestsPage() {
  await connection(); // before the client: auth and the phase read the clock (ruling R2)
  const items = await listHomeworkForTeacher(await createServerSupabase(), "test");
  const now = new Date().getTime();
  return (
    <main>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Class tests</h1>
        <Link
          href="/teacher/tests/new"
          className="rounded border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/25 dark:hover:bg-white/10"
        >
          + New class test
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="mt-6 text-black/70 dark:text-white/70">No class tests yet.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {items.map((t) => (
            <li key={t.id} className="rounded border border-black/15 p-4 dark:border-white/20">
              <Link href={`/teacher/tests/${t.id}`} className="text-lg font-semibold underline">
                {t.title}
              </Link>
              <span className="ml-2 rounded bg-black/10 px-2 py-0.5 text-xs dark:bg-white/15">
                {PHASE[testPhase(t.opensAt, t.dueAt, now)]}
              </span>
              {t.isScheduled && (
                <p className="mt-1 text-sm">
                  <span className="mr-2 rounded bg-black/10 px-2 py-0.5 text-xs dark:bg-white/15">Scheduled</span>
                  Shows from <UkTime at={t.visibleFrom} teacher />
                </p>
              )}
              <p className="mt-1 text-sm">
                Starts <UkTime at={t.opensAt} teacher />
              </p>
              <p className="mt-1 text-sm">
                Ends <UkTime at={t.dueAt} teacher />
              </p>
              <p className="mt-1 text-sm">
                {t.submittedCount}/{t.studentCount} submitted
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
