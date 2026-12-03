import Link from "next/link";
import { connection } from "next/server";
import { UkTime } from "@/components/UkTime";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusTag } from "@/components/ui/StatusTag";
import { listHomeworkForTeacher } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { PHASE_KIND, PHASE_LABEL, testPhase } from "@/lib/tests/phase";
import { formatUkDay } from "@/lib/time/uk";
import { breakText, muted } from "@/lib/ui/styles";


export const metadata = { title: "Class tests" };

export default async function TeacherTestsPage() {
  const client = await createServerSupabase();
  await connection(); // the phase reads the clock
  const items = await listHomeworkForTeacher(client, "test");
  const now = new Date().getTime();
  return (
    <main id="content">
      <PageHeader
        title="Class tests"
        actions={items.length > 0 ? <LinkButton href="/teacher/tests/new">New class test</LinkButton> : undefined}
      />
      {items.length === 0 ? (
        <EmptyState title="No class tests yet.">
          <p>Schedule one and it will count down for your students.</p>
          <div className="mt-4">
            <LinkButton href="/teacher/tests/new">New class test</LinkButton>
          </div>
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((t) => {
            const phase = testPhase(t.opensAt, t.dueAt, now);
            return (
              <Card key={t.id} as="li">
                <Link
                  href={`/teacher/tests/${t.id}`}
                  className={`font-display text-xl font-extrabold tracking-[-0.02em] underline decoration-2 underline-offset-4 ${breakText}`}
                >
                  {t.title}
                </Link>
                <p className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusTag kind="info">TEST · {formatUkDay(new Date(t.opensAt))}</StatusTag>
                  <StatusTag kind={PHASE_KIND[phase]}>{PHASE_LABEL[phase]}</StatusTag>
                  <span className="font-mono text-sm font-bold">
                    {t.submittedCount}/{t.studentCount} submitted
                  </span>
                </p>
                {t.isScheduled && (
                  <p className={`mt-2 text-sm ${muted}`}>
                    Scheduled · Shows from <UkTime at={t.visibleFrom} teacher />
                  </p>
                )}
                <p className={`mt-2 text-sm ${muted}`}>
                  Starts <UkTime at={t.opensAt} teacher />
                </p>
                <p className={`mt-1 text-sm ${muted}`}>
                  Ends <UkTime at={t.dueAt} teacher />
                </p>
              </Card>
            );
          })}
        </ul>
      )}
    </main>
  );
}
