import Link from "next/link";
import { connection } from "next/server";
import { PendingCard } from "@/components/PendingCard";
import { ProgressTiles } from "@/components/ProgressTiles";
import { listMyItems, listMySolutions, listQuestionFiles } from "@/lib/homework/queries";
import { testPhase } from "@/lib/tests/phase";
import { formatUkClock, testWindowLabel } from "@/lib/time/uk";
import { markText } from "@/lib/marking/format";
import { getMyProgress, listRecentlyMarked } from "@/lib/progress/queries";
import { pendingBanner } from "@/lib/homework/pending";
import { createServerSupabase } from "@/lib/supabase/server";
import { Card } from "@/components/ui/Card";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusTag } from "@/components/ui/StatusTag";
import { itemKind } from "@/components/ItemStatus";
import { breakText, linkButton, pageWrap, sectionTitle } from "@/lib/ui/styles";
import { RefreshWhenReturning } from "@/components/RefreshWhenReturning";

export const metadata = { title: "Home" };

export default async function StudentHome() {
  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  const { data: p } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", auth.user?.id ?? "")
    .maybeSingle();
  const banner = pendingBanner(await listMyItems(supabase));
  const tests = await listMyItems(supabase, "test");
  const files = await Promise.all(banner.items.map((i) => listQuestionFiles(supabase, i.assignmentId)));
  const [progress, recent] = await Promise.all([
    getMyProgress(supabase, auth.user?.id ?? ""),
    listRecentlyMarked(supabase),
  ]);
  const solutions = await listMySolutions(supabase, recent.map((r) => r.assignmentId));
  await connection(); // request time: the clock below must not be prerendered
  const now = new Date();
  const liveTests = tests
    .filter((t) => !t.isExcused)
    .map((t) => ({ t, phase: testPhase(t.effectiveOpensAt, t.effectiveDueAt, now.getTime()) }))
    .filter((x) => x.phase !== "finished");
  const name = (p?.display_name ?? "").trim();
  return (
    <main id="content" className={pageWrap}>
      <RefreshWhenReturning />
      {banner.count > 0 ? (
        <PageHeader
          title={name ? `Hi ${name},` : "Hi,"}
          highlight={`you have ${banner.count === 1 ? "1 thing" : `${banner.count}`} to do`}
        />
      ) : (
        <PageHeader title={name ? `Hi ${name}.` : "Hi!"} highlight="All done for now." />
      )}
      <p role="status" className="sr-only">
        {banner.text}
      </p>
      {banner.count > 0 && (
        <section className="mt-8">
          <h2 className={sectionTitle}>Pending</h2>
          <ul className="mt-4 flex flex-col gap-4">
            {banner.items.map((i, idx) => (
              <PendingCard key={i.assignmentId} item={i} file={files[idx][0]} now={now} />
            ))}
          </ul>
        </section>
      )}
      {liveTests.length > 0 && (
        <section className="mt-10">
          <h2 className={sectionTitle}>Class tests</h2>
          <ul className="mt-4 flex flex-col gap-4">
            {liveTests.map(({ t, phase }) => (
              <Card as="li" key={t.assignmentId} tone={phase === "running" ? "highlight" : "plain"}>
                {phase === "running" ? (
                  <>
                    <p className={`font-display text-lg font-extrabold ${breakText}`}>{`${t.title}: running now, ends ${formatUkClock(new Date(t.effectiveDueAt))}`}</p>
                    <LinkButton href={`/tests/${t.assignmentId}`} className="mt-3">
                      Open test
                    </LinkButton>
                  </>
                ) : (
                  <p className={`font-medium ${breakText}`}>
                    <Link href={`/tests/${t.assignmentId}`} className="font-display font-bold underline">
                      {t.title}
                    </Link>
                    {`, ${testWindowLabel(new Date(t.effectiveOpensAt), new Date(t.effectiveDueAt))}`}
                  </p>
                )}
              </Card>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-10">
        <h2 className={sectionTitle}>My progress</h2>
        <ProgressTiles progress={progress} />
        <Link href="/progress" className={`mt-2 ${linkButton}`}>
          See full history
        </Link>
      </section>
      <section className="mt-10">
        <h2 className={sectionTitle}>Recently marked</h2>
        {recent.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="Nothing marked yet.">Marked work shows up here.</EmptyState>
          </div>
        ) : (
          <ul className="mt-4 flex flex-col gap-4">
            {recent.map((r) => (
              <Card as="li" key={r.assignmentId}>
                <p className={`font-display text-lg font-extrabold ${breakText}`}>
                  {r.title},{" "}
                  <span className="font-mono text-2xl font-bold">{markText(r.mark ?? 0, r.maxMarks)}</span>
                </p>
                <p className="mt-1">
                  <StatusTag kind={itemKind(r)}>Marked</StatusTag>
                </p>
                {r.feedback && <p className={`mt-2 whitespace-pre-wrap text-sm ${breakText}`}>&ldquo;{r.feedback}&rdquo;</p>}
                {solutions.has(r.assignmentId) && (
                  <LinkButton
                    href={r.kind === "test" ? `/tests/${r.assignmentId}#solution` : `/homework/${r.assignmentId}#solution`}
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                  >
                    View solution
                  </LinkButton>
                )}
              </Card>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
