import { DownloadButton } from "@/components/DownloadButton";
import { Card } from "@/components/ui/Card";
import { BUCKET } from "@/lib/files/rules";
import type { FileRow } from "@/lib/files/types";
import { muted, breakText, sectionTitle } from "@/lib/ui/styles";

/** The solution download, or the notice that explains why there is none. The anchor is `#solution`. */
export function SolutionSection({ solution, notice }: { solution: FileRow | null; notice: string | null }) {
  return (
    <section id="solution" className="mt-8" aria-labelledby="solution-heading">
      <h2 id="solution-heading" className={sectionTitle}>
        Solution
      </h2>
      <Card tone={solution ? "plain" : "muted"} className="mt-3">
        {solution ? (
          <p className="flex flex-wrap items-center gap-3">
            <span className={`min-w-0 ${breakText}`}>{solution.originalName}</span>
            <DownloadButton
              bucket={BUCKET.solution}
              objectPath={solution.objectPath}
              downloadName={solution.originalName}
              label="Download solution"
            />
          </p>
        ) : (
          <p className={`text-sm ${muted} ${breakText}`}>{notice}</p>
        )}
      </Card>
    </section>
  );
}
