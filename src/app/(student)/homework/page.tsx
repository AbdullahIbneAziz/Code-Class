import Link from "next/link";
import { connection } from "next/server";
import { listMyItems } from "@/lib/homework/queries";
import { homeworkTab, itemLabel } from "@/lib/homework/status";
import { createServerSupabase } from "@/lib/supabase/server";
import { dueLabel } from "@/lib/time/uk";
import { breakText, cardClass, cardHover, muted, tabActive, tabClass, tabIdle } from "@/lib/ui/styles";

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
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">Homework</h1>
      <nav aria-label="Homework tabs" className="mt-4 flex gap-2">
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
      {shown.length === 0 && active === "pending" && (
        <p className={`mt-4 ${muted}`}>Nothing to do right now.</p>
      )}
      {shown.length === 0 && active === "submitted" && (
        <p className={`mt-4 ${muted}`}>Nothing submitted yet.</p>
      )}
      {shown.length === 0 && active === "marked" && (
        <p className={`mt-4 ${muted}`}>Nothing marked yet.</p>
      )}
      <ul className="mt-4 flex flex-col gap-3">
        {shown.map((i) => (
          <li key={i.assignmentId}>
            <Link
              href={`/homework/${i.assignmentId}`}
              className={`block ${cardClass} ${cardHover}`}
            >
              <span className={`block text-lg font-semibold ${breakText}`}>{i.title}</span>
              <span className="block text-sm">
                {i.actionState === "missed" ? "LATE, " : ""}
                {dueLabel(new Date(i.effectiveDueAt), now)}
              </span>
              <span className={`block text-sm ${muted}`}>{itemLabel(i)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
