import { DownloadButton } from "@/components/DownloadButton";
import { BUCKET } from "@/lib/files/rules";
import type { FileRow } from "@/lib/files/types";
import { muted, breakText } from "@/lib/ui/styles";

/** The solution download, or the notice that explains why there is none. The anchor is `#solution`. */
export function SolutionSection({ solution, notice }: { solution: FileRow | null; notice: string | null }) {
  return (
    <section id="solution" className="mt-6" aria-labelledby="solution-heading">
      <h2 id="solution-heading" className="text-lg font-semibold">
        Solution
      </h2>
      {solution ? (
        <p className="mt-2">
          <span className={`mr-3 ${breakText}`}>{solution.originalName}</span>
          <DownloadButton
            bucket={BUCKET.solution}
            objectPath={solution.objectPath}
            downloadName={solution.originalName}
            label="Download solution"
          />
        </p>
      ) : (
        <p className={`mt-2 text-sm ${muted}`}>{notice}</p>
      )}
    </section>
  );
}
