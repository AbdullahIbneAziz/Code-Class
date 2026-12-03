import { DownloadButton } from "@/components/DownloadButton";
import { UkTime } from "@/components/UkTime";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { BUCKET } from "@/lib/files/rules";
import { listLectures } from "@/lib/lectures/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { breakText, monoText, muted, pageWrap, sectionTitle } from "@/lib/ui/styles";

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

export const metadata = { title: "Lectures" };

export default async function StudentLecturesPage() {
  const lectures = await listLectures(await createServerSupabase());
  return (
    <main id="content" className={pageWrap}>
      <PageHeader title="Lectures" />
      {lectures.length === 0 && <EmptyState title="No lectures yet. Your teacher will add them here." />}
      <div className="flex flex-col gap-5">
        {lectures.map((l) => (
          <Card key={l.id} as="article" tone="raised" aria-label={l.title}>
            <h2 className={`${sectionTitle} ${breakText}`}>{l.title}</h2>
            {l.description && <p className={`mt-1 whitespace-pre-wrap ${breakText}`}>{l.description}</p>}
            <p className={`mt-1 ${monoText} ${muted}`}>
              <UkTime at={l.createdAt} />
            </p>
            <ul className="mt-3 flex flex-col gap-2">
              {l.files.map((f) => (
                <li
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border-2 border-outline bg-page p-3"
                >
                  <span className="min-w-0">
                    <span className={`block ${monoText} ${breakText}`}>{f.originalName}</span>
                    <span className={`block ${monoText} ${muted}`}>{sizeLabel(f.sizeBytes)}</span>
                  </span>
                  <DownloadButton bucket={BUCKET.lecture} objectPath={f.objectPath} downloadName={f.originalName} />
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </main>
  );
}
