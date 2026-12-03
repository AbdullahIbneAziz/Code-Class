import Link from "next/link";
import { connection } from "next/server";
import { ItemStatusTag } from "@/components/ItemStatus";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { listMyItems } from "@/lib/homework/queries";
import type { StudentItem } from "@/lib/homework/types";
import { testPhase } from "@/lib/tests/phase";
import { createServerSupabase } from "@/lib/supabase/server";
import { testWindowLabel } from "@/lib/time/uk";
import { breakText, monoText, pageWrap, sectionTitle } from "@/lib/ui/styles";
import { RefreshWhenReturning } from "@/components/RefreshWhenReturning";

export const metadata = { title: "Class tests" };

export default async function StudentTestsPage() {
  const items = await listMyItems(await createServerSupabase(), "test");
  await connection(); // request time: the phase below must not be prerendered
  const nowMs = new Date().getTime();
  const phaseOf = (i: StudentItem) => testPhase(i.effectiveOpensAt, i.effectiveDueAt, nowMs);
  const sections = [
    { title: "Running now", running: true, items: items.filter((i) => phaseOf(i) === "running") },
    { title: "Upcoming", running: false, items: items.filter((i) => phaseOf(i) === "upcoming") },
    {
      title: "Finished",
      running: false,
      items: items
        .filter((i) => phaseOf(i) === "finished")
        .sort((a, b) => Date.parse(b.effectiveDueAt) - Date.parse(a.effectiveDueAt)),
    },
  ].filter((s) => s.items.length > 0);
  return (
    <main id="content" className={pageWrap}>
      <RefreshWhenReturning />
      <PageHeader title="Class tests" />
      {sections.length === 0 && (
        <EmptyState title="No class tests coming up.">When your teacher sets one, it will be here.</EmptyState>
      )}
      {sections.map((s) => (
        <section key={s.title} className="mt-8 first:mt-0">
          <h2 className={sectionTitle}>{s.title}</h2>
          <ul className="mt-4 flex flex-col gap-4">
            {s.items.map((i) => (
              <li key={i.assignmentId}>
                <Link href={`/tests/${i.assignmentId}`} className="block rounded-[22px] [&:hover>div]:bg-sun-soft">
                  <Card tone={s.running ? "highlight" : "plain"}>
                    <span className={`block font-display text-xl font-extrabold tracking-[-0.02em] ${breakText}`}>{i.title}</span>
                    <span className={`mt-2 flex flex-wrap items-center gap-2 ${monoText}`}>
                      <ItemStatusTag item={i} />
                      <span>{testWindowLabel(new Date(i.effectiveOpensAt), new Date(i.effectiveDueAt))}</span>
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
