import Link from "next/link";
import { connection } from "next/server";
import { listMyItems } from "@/lib/homework/queries";
import { itemLabel } from "@/lib/homework/status";
import type { StudentItem } from "@/lib/homework/types";
import { testPhase } from "@/lib/tests/phase";
import { createServerSupabase } from "@/lib/supabase/server";
import { testWindowLabel } from "@/lib/time/uk";

export default async function StudentTestsPage() {
  const items = await listMyItems(await createServerSupabase(), "test");
  await connection(); // request time: the phase below must not be prerendered
  const nowMs = new Date().getTime();
  const phaseOf = (i: StudentItem) => testPhase(i.effectiveOpensAt, i.effectiveDueAt, nowMs);
  const sections = [
    { title: "Running now", items: items.filter((i) => phaseOf(i) === "running") },
    { title: "Upcoming", items: items.filter((i) => phaseOf(i) === "upcoming") },
    {
      title: "Finished",
      items: items
        .filter((i) => phaseOf(i) === "finished")
        .sort((a, b) => Date.parse(b.effectiveDueAt) - Date.parse(a.effectiveDueAt)),
    },
  ].filter((s) => s.items.length > 0);
  return (
    <main className="mx-auto w-full max-w-2xl p-6">
      <h1 className="text-2xl font-semibold">Class tests</h1>
      {sections.length === 0 && <p className="mt-4 text-black/70 dark:text-white/70">No class tests yet.</p>}
      {sections.map((s) => (
        <section key={s.title} className="mt-6">
          <h2 className="text-lg font-semibold">{s.title}</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {s.items.map((i) => (
              <li key={i.assignmentId}>
                <Link
                  href={`/tests/${i.assignmentId}`}
                  className="block rounded border border-black/15 p-4 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
                >
                  <span className="block text-lg font-semibold">{i.title}</span>
                  <span className="block text-sm">
                    {testWindowLabel(new Date(i.effectiveOpensAt), new Date(i.effectiveDueAt))}
                  </span>
                  <span className="block text-sm text-black/70 dark:text-white/70">{itemLabel(i)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
