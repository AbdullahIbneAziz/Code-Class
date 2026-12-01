import { DownloadButton } from "@/components/DownloadButton";
import { BUCKET } from "@/lib/files/rules";
import type { FileRow } from "@/lib/files/types";
import { muted, breakText } from "@/lib/ui/styles";

/** The student's "Questions" section. `headingId` (the test page) links the section to its heading. */
export function QuestionList({ files, headingId }: { files: FileRow[]; headingId?: string }) {
  return (
    <section className="mt-6" aria-labelledby={headingId}>
      <h2 id={headingId} className="text-lg font-semibold">
        Questions
      </h2>
      {files.length === 0 && <p className={`mt-2 text-sm ${muted}`}>No question files.</p>}
      <ul className="mt-2">
        {files.map((f) => (
          <li key={f.id} className="py-1">
            <span className={`mr-3 ${breakText}`}>{f.originalName}</span>
            <DownloadButton bucket={BUCKET.question} objectPath={f.objectPath} downloadName={f.originalName} />
          </li>
        ))}
      </ul>
    </section>
  );
}
