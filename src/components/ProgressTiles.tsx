import { StatTile } from "@/components/ui/StatTile";
import { formatPct } from "@/lib/progress/format";
import type { Progress } from "@/lib/progress/types";

export function ProgressTiles({ progress }: { progress: Progress }) {
  return (
    <div role="group" aria-label="Progress summary" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <StatTile label="Submitted" value={progress.submitted} />
      <StatTile label="Late" value={progress.late} tone={progress.late > 0 ? "late" : "plain"} />
      <StatTile label="Not handed in" value={progress.missed} />
      <StatTile label="HW avg" value={formatPct(progress.hwAvgPct)} />
      <StatTile label="Test avg" value={formatPct(progress.testAvgPct)} />
    </div>
  );
}
