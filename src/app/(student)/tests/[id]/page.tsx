import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DownloadButton } from "@/components/DownloadButton";
import { TestClock } from "@/components/TestClock";
import { SolutionSection } from "@/components/SolutionSection";
import { UkTime } from "@/components/UkTime";
import { YourMark } from "@/components/YourMark";
import { BUCKET } from "@/lib/files/rules";
import { getMyItem, listMySolutions, listQuestionFiles } from "@/lib/homework/queries";
import { itemLabel, solutionNotice } from "@/lib/homework/status";
import { testPhase } from "@/lib/tests/phase";
import { createServerSupabase } from "@/lib/supabase/server";
import { SubmitPanel } from "../../homework/[id]/SubmitPanel";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StudentTestDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const client = await createServerSupabase();
  const item = await getMyItem(client, id, "test");
  if (!item) notFound(); // hidden, unassigned, a homework or unknown: nothing is rendered
  await connection(); // the clock is read below
  const serverNow = new Date().getTime();
  const phase = testPhase(item.effectiveOpensAt, item.effectiveDueAt, serverNow);
  // No countdown for an excused student: its "Upload now" warnings don't apply to them.
  const clock =
    phase === "finished" || item.isExcused ? null : (
      <TestClock
        key={phase}
        opensAt={item.effectiveOpensAt}
        dueAt={item.effectiveDueAt}
        serverNow={serverNow}
      />
    );
  // The question list is whatever RLS returns; it is not even requested before this student's own start.
  const files = phase === "upcoming" ? [] : await listQuestionFiles(client, id);
  const solution = phase === "upcoming" ? null : ((await listMySolutions(client, [id])).get(id) ?? null);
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
    <main className="mx-auto w-full max-w-2xl p-6">
      <h1 className="text-2xl font-semibold">{item.title}</h1>
      <p className="mt-2 text-sm">
        Starts <UkTime at={item.effectiveOpensAt} />
      </p>
      <p className="mt-1 text-sm">
        Ends <UkTime at={item.effectiveDueAt} />
      </p>
      <p className="mt-1 text-sm text-black/70 dark:text-white/70">{itemLabel(item)}</p>
      {clock}
      {phase === "upcoming" ? (
        <p className="mt-4">The questions will appear here when the test starts.</p>
      ) : (
        <>
          {instructions && <p className="mt-4 whitespace-pre-wrap">{instructions}</p>}
          <section className="mt-6" aria-labelledby="questions-heading">
            <h2 id="questions-heading" className="text-lg font-semibold">
              Questions
            </h2>
            {files.length === 0 && <p className="mt-2 text-sm text-black/70 dark:text-white/70">No question files.</p>}
            <ul className="mt-2">
              {files.map((f) => (
                <li key={f.id} className="py-1">
                  <span className="mr-3">{f.originalName}</span>
                  <DownloadButton bucket={BUCKET.question} objectPath={f.objectPath} downloadName={f.originalName} />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <YourMark item={item} />
      <SubmitPanel item={panelItem} deadlinePassed={phase === "finished"} opened={phase !== "upcoming"} />
      {phase !== "upcoming" && <SolutionSection solution={solution} notice={notice} />}
    </main>
  );
}
