import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { QuestionList } from "@/components/QuestionList";
import { UkTime } from "@/components/UkTime";
import { SolutionSection } from "@/components/SolutionSection";
import { YourMark } from "@/components/YourMark";
import { getMyItem, listMySolutions, listQuestionFiles } from "@/lib/homework/queries";
import { hasPassed, solutionNotice } from "@/lib/homework/status";
import { SubmitPanel } from "@/components/SubmitPanel";
import { createServerSupabase } from "@/lib/supabase/server";
import { ItemStatusTag } from "@/components/ItemStatus";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { breakText, monoText, muted, pageWrap } from "@/lib/ui/styles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The item's title when this user can see it (RLS decides); otherwise a generic one. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Homework" };
  const client = await createServerSupabase();
  const item = await getMyItem(client, id);
  return { title: item?.title ?? "Homework" };
}

export default async function StudentHomeworkDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const client = await createServerSupabase();
  const item = await getMyItem(client, id);
  if (!item) notFound(); // hidden, unassigned or unknown: nothing is rendered
  const files = await listQuestionFiles(client, id);
  const solution = (await listMySolutions(client, [id])).get(id) ?? null;
  await connection(); // the clock is read below
  const deadlinePassed = hasPassed(item.effectiveDueAt);
  const notice = solutionNotice({
    available: solution !== null,
    hasSubmission: item.hasSubmission,
    isExcused: item.isExcused,
    unlockedForAll: item.solutionUnlockedForAll,
    deadlinePassed,
  });
  return (
    <main id="content" className={pageWrap}>
      <div className="mx-auto max-w-2xl">
        <PageHeader eyebrow="Homework" title={item.title} />
        <div className={`-mt-3 flex flex-col items-start gap-2 ${monoText}`}>
          <p>
            Due <UkTime at={item.effectiveDueAt} />
          </p>
          <p>
            <ItemStatusTag item={item} />
          </p>
        </div>
        {item.instructions && (
          <Card tone="muted" className="mt-6">
            <p className={`mb-2 font-mono text-xs font-bold uppercase tracking-wider ${muted}`}>The task</p>
            <p className={`whitespace-pre-wrap ${breakText}`}>{item.instructions}</p>
          </Card>
        )}
        <QuestionList files={files} />
        <YourMark item={item} />
        <SubmitPanel item={item} deadlinePassed={deadlinePassed} />
        <SolutionSection solution={solution} notice={notice} />
      </div>
    </main>
  );
}
