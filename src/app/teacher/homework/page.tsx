import Link from "next/link";
import { UkTime } from "@/components/UkTime";
import { listHomeworkForTeacher } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { badge, breakText, buttonBase, cardClass, muted } from "@/lib/ui/styles";

export default async function TeacherHomeworkPage() {
  const items = await listHomeworkForTeacher(await createServerSupabase());
  return (
    <main>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Homework</h1>
        <Link
          href="/teacher/homework/new"
          className={buttonBase}
        >
          + New homework
        </Link>
      </div>
      {items.length === 0 ? (
        <p className={`mt-6 ${muted}`}>No homework yet.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {items.map((h) => (
            <li key={h.id} className={cardClass}>
              <Link href={`/teacher/homework/${h.id}`} className={`text-lg font-semibold underline ${breakText}`}>
                {h.title}
              </Link>
              {h.isScheduled && (
                <p className="mt-1 text-sm">
                  <span className={`mr-2 ${badge}`}>Scheduled</span>
                  Shows from <UkTime at={h.visibleFrom} teacher />
                </p>
              )}
              <p className="mt-1 text-sm">
                Due <UkTime at={h.dueAt} teacher />
              </p>
              <p className="mt-1 text-sm">
                {h.submittedCount}/{h.studentCount} submitted
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
