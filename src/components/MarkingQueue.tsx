import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { itemKind } from "@/components/ItemStatus";
import { StatusTag } from "@/components/ui/StatusTag";
import { MarkForm } from "@/components/MarkForm";
import { UkTime } from "@/components/UkTime";
import type { StudentItem } from "@/lib/homework/types";
import { breakText } from "@/lib/ui/styles";

export function MarkingQueue({ items }: { items: StudentItem[] }) {
  if (items.length === 0)
    return (
      <div className="mt-6">
        <EmptyState title="Nothing to mark. Nice." />
      </div>
    );
  return (
    <section className="mt-6 overflow-hidden rounded-[22px] border-2 border-outline bg-surface shadow-hard">
      <div className="flex items-center justify-between gap-3 bg-ink px-5 py-3 text-page">
        <h2 className="font-display text-xl font-extrabold">
          Needs marking ({items.length})
        </h2>
        <span
          aria-hidden="true"
          className="rounded-lg bg-sun px-2.5 py-1 font-mono text-sm font-bold text-on-fill"
        >
          {items.length}
        </span>
      </div>
      <ul className="flex flex-col gap-4 p-4">
        {items.map((i) => (
          <Card
            as="li"
            tone="raised"
            key={`${i.assignmentId}:${i.studentId}`}
            aria-label={`${i.title}, ${i.studentName}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={`font-display font-bold ${breakText}`}>
                {i.title}, {i.studentName}
                {i.isLate ? " (late)" : ""}
              </p>
              <StatusTag kind={itemKind(i)}>
                {i.isLate ? "Late" : "On time"}
              </StatusTag>
            </div>
            {i.submittedAt && (
              <p className="mt-1 text-sm text-muted">
                Submitted <UkTime at={i.submittedAt} teacher />
              </p>
            )}
            <MarkForm item={i} />
          </Card>
        ))}
      </ul>
    </section>
  );
}
