import { StatusTag } from "@/components/ui/StatusTag";
import type { Grid } from "@/lib/homework/grid";
import { formatUk } from "@/lib/time/uk";
import { breakText } from "@/lib/ui/styles";

const legend = [
  { kind: "ok", text: "On time, marked" },
  { kind: "late", text: "Late" },
  { kind: "mark", text: "To mark" },
  { kind: "open", text: "Not handed in yet" },
  { kind: "excused", text: "Excused" },
  { kind: "danger", text: "Overdue" },
] as const;

/** One row per student, one column per homework; every cell says its status in words as well as colour. */
export function HomeworkStatusGrid({ grid }: { grid: Grid }) {
  return (
    <div>
      <div
        role="region"
        aria-label="Homework status grid"
        tabIndex={0}
        className="relative overflow-x-auto rounded-[14px] border-2 border-outline bg-surface"
      >
        <table className="w-full min-w-[34rem] border-separate border-spacing-x-2 border-spacing-y-2 text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-44 min-w-44 px-2 text-left font-mono text-xs font-bold text-muted">
                Student
              </th>
              {grid.columns.map((c) => (
                <th key={c.id} scope="col" className={`px-1 text-left align-bottom font-mono text-xs font-bold text-muted ${breakText}`}>
                  <span className="block">{c.title}</span>
                  <span className="block font-normal">{formatUk(new Date(c.dueAt))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((r) => (
              <tr key={r.studentId}>
                <th scope="row" className={`w-44 min-w-44 px-2 text-left font-bold ${breakText}`}>
                  {r.name}
                  {r.inactive ? <span className="font-normal text-muted"> (inactive)</span> : null}
                </th>
                {r.cells.map((cell, i) => (
                  <td key={grid.columns[i].id} className="px-0">
                    <StatusTag kind={cell.kind}>
                      <span aria-hidden="true" title={cell.label}>
                        {cell.text}
                      </span>
                      <span className="sr-only">{`${r.name}, ${grid.columns[i].title}: ${cell.label}`}</span>
                    </StatusTag>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label="Legend" className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {legend.map((l) => (
          <li key={l.kind} className="flex items-center gap-2">
            <StatusTag kind={l.kind}>&nbsp;</StatusTag>
            {l.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
