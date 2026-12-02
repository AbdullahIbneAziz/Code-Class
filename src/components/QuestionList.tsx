import { DownloadButton } from "@/components/DownloadButton";
import { Card } from "@/components/ui/Card";
import { BUCKET } from "@/lib/files/rules";
import type { FileRow } from "@/lib/files/types";
import { breakText, monoText, muted, sectionTitle } from "@/lib/ui/styles";

/** The student's "Questions" section. `headingId` (the test page) links the section to its heading. */
export function QuestionList({ files, headingId }: { files: FileRow[]; headingId?: string }) {
  return (
    <section className="mt-8" aria-labelledby={headingId}>
      <h2 id={headingId} className={sectionTitle}>
        Questions
      </h2>
      {files.length === 0 && <p className={`mt-2 text-sm ${muted}`}>No question files.</p>}
      <ol className="mt-3 flex flex-col gap-3">
        {files.map((f, n) => (
          <Card as="li" key={f.id} className="flex flex-wrap items-center gap-3">
            <span aria-hidden="true" className={`${monoText} font-bold text-muted`}>
              {String(n + 1).padStart(2, "0")}
            </span>
            <span className={`min-w-0 flex-1 ${breakText}`}>{f.originalName}</span>
            <DownloadButton bucket={BUCKET.question} objectPath={f.objectPath} downloadName={f.originalName} />
          </Card>
        ))}
      </ol>
    </section>
  );
}
