import Link from "next/link";
import { connection } from "next/server";
import { UkTime } from "@/components/UkTime";
import { listHomeworkForTeacher } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { testPhase } from "@/lib/tests/phase";
import { badge, breakText, buttonBase, cardClass, muted } from "@/lib/ui/styles";

const PHASE = { upcoming: "Upcoming", running: "Running", finished: "Finished" } as const;

export default async function TeacherTestsPage() {
  const client = await createServerSupabase();
  await connection(); // the phase reads the clock
  const items = await listHomeworkForTeacher(client, "test");
  const now = new Date().getTime();
  return (
    <main>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Class tests</h1>
        <Link
          href="/teacher/tests/new"
          className={buttonBase}
        >
          + New class test
        </Link>
      </div>
      {items.length === 0 ? (
        <p className={`mt-6 ${muted}`}>No class tests yet.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {items.map((t) => (
            <li key={t.id} className={cardClass}>
              <Link href={`/teacher/tests/${t.id}`} className={`text-lg font-semibold underline ${breakText}`}>
                {t.title}
              </Link>
              <span className={`ml-2 ${badge}`}>
                {PHASE[testPhase(t.opensAt, t.dueAt, now)]}
              </span>
              {t.isScheduled && (
                <p className="mt-1 text-sm">
                  <span className={`mr-2 ${badge}`}>Scheduled</span>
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
