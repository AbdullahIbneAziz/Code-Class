import Link from "next/link";
import { connection } from "next/server";
import { ProgressTiles } from "@/components/ProgressTiles";
import { UkTime } from "@/components/UkTime";
import { statusLabel } from "@/lib/homework/status";
import { markText } from "@/lib/marking/format";
import { getMyProgress, listMyHistory } from "@/lib/progress/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusTag } from "@/components/ui/StatusTag";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { itemKind } from "@/components/ItemStatus";
import { breakText, muted, pageWrap } from "@/lib/ui/styles";
import { RefreshWhenReturning } from "@/components/RefreshWhenReturning";

export const metadata = { title: "My progress" };

export default async function ProgressPage() {
  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  const [progress, items] = await Promise.all([getMyProgress(supabase, auth.user?.id ?? ""), listMyHistory(supabase)]);
  await connection(); // request time, as the other student pages do
  return (
    <main id="content" className={pageWrap}>
      <RefreshWhenReturning />
      <PageHeader title="My progress" />
      <ProgressTiles progress={progress} />
      <p className={`mt-4 text-sm ${muted}`}>
        Work not handed in counts as 0%. Excused work and work not yet marked don&apos;t count in the averages.
      </p>
      {items.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="Nothing here yet">Your homework and tests will show up here once your teacher sets them.</EmptyState>
        </div>
      ) : (
      <Card className="mt-6">
        <div role="region" aria-label="Your homework and tests" tabIndex={0} className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead>
            <tr className="border-b-2 border-outline font-mono text-xs uppercase tracking-wider">
              <th scope="col" className="py-2 pr-3">Item</th>
              <th scope="col" className="py-2 pr-3">Type</th>
              <th scope="col" className="py-2 pr-3">Due</th>
              <th scope="col" className="py-2 pr-3">Status</th>
              <th scope="col" className="py-2">Mark</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.assignmentId} className="border-b border-line align-top last:border-b-0">
                <td className={`min-w-48 py-3 pr-3 ${breakText}`}>
                  <Link
                    href={i.kind === "test" ? `/tests/${i.assignmentId}` : `/homework/${i.assignmentId}`}
                    className="font-display font-bold text-link underline"
                  >
                    {i.title}
                  </Link>
                </td>
                <td className="py-3 pr-3">{i.kind === "test" ? "Test" : "Homework"}</td>
                <td className="py-3 pr-3">
                  <UkTime at={i.effectiveDueAt} />
                </td>
                <td className="py-3 pr-3">
                  <StatusTag kind={itemKind(i)}>{statusLabel(i)}</StatusTag>
                </td>
                <td className={`py-3 font-mono text-lg font-bold`}>
                  {i.isMarked && i.mark !== null ? markText(i.mark, i.maxMarks) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </Card>
      )}
    </main>
  );
}
