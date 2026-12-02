import Link from "next/link";
import { connection } from "next/server";
import { ItemStatusTag } from "@/components/ItemStatus";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { listMyItems } from "@/lib/homework/queries";
import { homeworkTab } from "@/lib/homework/status";
import { createServerSupabase } from "@/lib/supabase/server";
import { dueLabel } from "@/lib/time/uk";
import { breakText, monoText, pageWrap, tabActive, tabClass, tabIdle } from "@/lib/ui/styles";
import { RefreshWhenReturning } from "@/components/RefreshWhenReturning";

const empty = {
  pending: { title: "No homework right now.", note: "Nothing waiting. Enjoy it." },
  submitted: { title: "Nothing submitted yet.", note: "Handed-in work shows up here." },
  marked: { title: "Nothing marked yet.", note: "Marks land here once your teacher has looked." },
} as const;

export const metadata = { title: "Homework" };

export default async function StudentHomeworkPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const active = tab === "submitted" || tab === "marked" ? tab : "pending";
  const items = await listMyItems(await createServerSupabase());
  await connection(); // request time: the clock below must not be prerendered
  const now = new Date();
  const shown = items.filter((i) => homeworkTab(i) === active);
  const tabs = [
    { key: "pending", label: "Pending" },
    { key: "submitted", label: "Submitted" },
    { key: "marked", label: "Marked" },
  ];
  return (
    <main className={pageWrap}>
      <RefreshWhenReturning />
      <PageHeader title="Homework" />
      <nav aria-label="Homework tabs" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/homework?tab=${t.key}`}
            aria-current={active === t.key ? "page" : undefined}
            className={`${tabClass} ${active === t.key ? tabActive : tabIdle}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {shown.length === 0 && (
        <div className="mt-6">
          <EmptyState title={empty[active].title}>{empty[active].note}</EmptyState>
        </div>
      )}
      <ul className="mt-6 flex flex-col gap-4">
        {shown.map((i) => (
          <li key={i.assignmentId}>
            <Link
              href={`/homework/${i.assignmentId}`}
              className="block rounded-[22px] [&:hover>div]:bg-sun-soft"
            >
              <Card>
                <span className={`block font-display text-xl font-extrabold tracking-[-0.02em] ${breakText}`}>{i.title}</span>
                <span className={`mt-2 flex flex-wrap items-center gap-2 ${monoText}`}>
                  <ItemStatusTag item={i} />
                  <span>
                    {i.actionState === "missed" ? "LATE, " : ""}
                    {dueLabel(new Date(i.effectiveDueAt), now)}
                  </span>
                </span>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
