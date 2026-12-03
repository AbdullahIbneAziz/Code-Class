import Link from "next/link";
import { UkTime } from "@/components/UkTime";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusTag } from "@/components/ui/StatusTag";
import { listHomeworkForTeacher } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { formatUkDay } from "@/lib/time/uk";
import { breakText, muted } from "@/lib/ui/styles";

export const metadata = { title: "Homework" };

export default async function TeacherHomeworkPage() {
  const items = await listHomeworkForTeacher(await createServerSupabase());
  return (
    <main id="content">
      <PageHeader
        title="Homework"
        actions={items.length > 0 ? <LinkButton href="/teacher/homework/new">New homework</LinkButton> : undefined}
      />
      {items.length === 0 ? (
        <EmptyState title="No homework yet.">
          <p>Set the first one and your class will see it.</p>
          <div className="mt-4">
            <LinkButton href="/teacher/homework/new">New homework</LinkButton>
          </div>
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((h) => (
            <Card key={h.id} as="li">
              <Link
                href={`/teacher/homework/${h.id}`}
                className={`font-display text-xl font-extrabold tracking-[-0.02em] underline decoration-2 underline-offset-4 ${breakText}`}
              >
                {h.title}
              </Link>
              <p className="mt-2 flex flex-wrap items-center gap-2">
                {h.isScheduled ? (
                  <StatusTag kind="info">OPENS {formatUkDay(new Date(h.visibleFrom))}</StatusTag>
                ) : (
                  <StatusTag kind="neutral">DUE {formatUkDay(new Date(h.dueAt))}</StatusTag>
                )}
                <span className="font-mono text-sm font-bold">
                  {h.submittedCount}/{h.studentCount} submitted
                </span>
              </p>
              {h.isScheduled && (
                <p className={`mt-2 text-sm ${muted}`}>
                  Scheduled · Shows from <UkTime at={h.visibleFrom} teacher />
                </p>
              )}
              <p className={`mt-1 text-sm ${muted}`}>
                Due <UkTime at={h.dueAt} teacher />
              </p>
            </Card>
          ))}
        </ul>
      )}
    </main>
  );
}
