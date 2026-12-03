import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { QuestionList } from "@/components/QuestionList";
import { TestClock } from "@/components/TestClock";
import { SolutionSection } from "@/components/SolutionSection";
import { UkTime } from "@/components/UkTime";
import { YourMark } from "@/components/YourMark";
import { getMyItem, listMySolutions, listQuestionFiles } from "@/lib/homework/queries";
import { solutionNotice } from "@/lib/homework/status";
import { testPhase } from "@/lib/tests/phase";
import { createServerSupabase } from "@/lib/supabase/server";
import { SubmitPanel } from "@/components/SubmitPanel";
import { ItemStatusTag } from "@/components/ItemStatus";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { breakText, monoText, muted, pageWrap } from "@/lib/ui/styles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The item's title when this user can see it (RLS decides); otherwise a generic one. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Class test" };
  const client = await createServerSupabase();
  const item = await getMyItem(client, id, "test");
  return { title: item?.title ?? "Class test" };
}

export default async function StudentTestDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const client = await createServerSupabase();
  const item = await getMyItem(client, id, "test");
  if (!item) notFound(); // hidden, unassigned, a homework or unknown: nothing is rendered
  await connection(); // the clock is read below
  const phase = testPhase(item.effectiveOpensAt, item.effectiveDueAt, new Date().getTime());
  // The question list is whatever RLS returns; it is not even requested before this student's own start.
  const files = phase === "upcoming" ? [] : await listQuestionFiles(client, id);
  const solution = phase === "upcoming" ? null : ((await listMySolutions(client, [id])).get(id) ?? null);
  // Read after the queries, so the countdown is not generous by their time. If the phase has moved on
  // meanwhile, the clock sees it is past its boundary and refreshes the page at once.
  const serverNow = new Date().getTime();
  // No countdown for an excused student: its "Upload now" warnings don't apply to them.
  const clock =
    phase === "finished" || item.isExcused ? null : (
      <TestClock
        key={phase}
        opensAt={item.effectiveOpensAt}
        dueAt={item.effectiveDueAt}
        serverNow={serverNow}
        phase={phase}
      />
    );
  // SubmitPanel is a client component: its props are serialised into the page, so the instructions
  // never go to it (they are rendered on the server below, and only once this student's test has started).
  const { instructions, ...panelItem } = item;
  const notice = solutionNotice({
    available: solution !== null,
    hasSubmission: item.hasSubmission,
    isExcused: item.isExcused,
    unlockedForAll: item.solutionUnlockedForAll,
    deadlinePassed: phase === "finished",
    kind: "test",
  });
  return (
    <main id="content" className={pageWrap}>
      <div className="mx-auto max-w-2xl">
        <PageHeader eyebrow="Class test" title={item.title} />
        <div className={`-mt-3 flex flex-col items-start gap-2 ${monoText}`}>
          <p>
            Starts <UkTime at={item.effectiveOpensAt} />
          </p>
          <p>
            Ends <UkTime at={item.effectiveDueAt} />
          </p>
          <p>
            <ItemStatusTag item={item} />
          </p>
        </div>
        {clock}
        {phase === "upcoming" ? (
          <Card tone="muted" className="mt-6">
            <p>The questions will appear here when the test starts.</p>
          </Card>
        ) : (
          <>
            {instructions && (
              <Card tone="muted" className="mt-6">
                <p className={`mb-2 font-mono text-xs font-bold uppercase tracking-wider ${muted}`}>The task</p>
                <p className={`whitespace-pre-wrap ${breakText}`}>{instructions}</p>
              </Card>
            )}
            <QuestionList files={files} headingId="questions-heading" />
          </>
        )}
        <YourMark item={item} />
        <SubmitPanel item={panelItem} deadlinePassed={phase === "finished"} opened={phase !== "upcoming"} />
        {phase !== "upcoming" && <SolutionSection solution={solution} notice={notice} />}
      </div>
    </main>
  );
}
