import { notFound } from "next/navigation";
import { connection } from "next/server";
import { QuestionList } from "@/components/QuestionList";
import { UkTime } from "@/components/UkTime";
import { SolutionSection } from "@/components/SolutionSection";
import { YourMark } from "@/components/YourMark";
import { getMyItem, listMySolutions, listQuestionFiles } from "@/lib/homework/queries";
import { hasPassed, itemLabel, solutionNotice } from "@/lib/homework/status";
import { SubmitPanel } from "@/components/SubmitPanel";
import { createServerSupabase } from "@/lib/supabase/server";
import { breakText, muted } from "@/lib/ui/styles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <h1 className={`text-2xl font-semibold ${breakText}`}>{item.title}</h1>
      <p className="mt-2 text-sm">
        Due <UkTime at={item.effectiveDueAt} />
      </p>
      <p className={`mt-1 text-sm ${muted}`}>{itemLabel(item)}</p>
      {item.instructions && <p className={`mt-4 whitespace-pre-wrap ${breakText}`}>{item.instructions}</p>}
      <QuestionList files={files} />
      <YourMark item={item} />
      <SubmitPanel item={item} deadlinePassed={deadlinePassed} />
      <SolutionSection solution={solution} notice={notice} />
    </main>
  );
}
