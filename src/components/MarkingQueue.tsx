import { MarkForm } from "@/components/MarkForm";
import { UkTime } from "@/components/UkTime";
import type { StudentItem } from "@/lib/homework/types";
import { breakText, cardCompactClass, muted } from "@/lib/ui/styles";

export function MarkingQueue({ items }: { items: StudentItem[] }) {
  if (items.length === 0) return <p className={`mt-6 ${muted}`}>Nothing to mark.</p>;
  return (
    <section className="mt-6 overflow-hidden rounded-[22px] border-2 border-outline bg-surface shadow-hard">
      <div className="flex items-center justify-between gap-3 bg-ink px-5 py-3 text-page">
        <h2 className="font-display text-xl font-extrabold">Needs marking ({items.length})</h2>
        <span aria-hidden="true" className="rounded-lg bg-sun px-2.5 py-1 font-mono text-sm font-bold text-on-fill">
          {items.length}
        </span>
      </div>
      <ul className="flex flex-col gap-4 p-4">
        {items.map((i) => (
          <li
            key={`${i.assignmentId}:${i.studentId}`}
            aria-label={`${i.title}, ${i.studentName}`}
            className={cardCompactClass}
          >
            <p className={`font-medium ${breakText}`}>
              {i.title}, {i.studentName}
              {i.isLate ? " (late)" : ""}
            </p>
            {i.submittedAt && (
              <p className="mt-1 text-sm">
                Submitted <UkTime at={i.submittedAt} teacher />
              </p>
            )}
            <MarkForm item={i} />
          </li>
        ))}
      </ul>
    </section>
  );
}
