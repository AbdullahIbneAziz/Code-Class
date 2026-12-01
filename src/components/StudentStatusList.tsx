import { MarkForm } from "@/components/MarkForm";
import { UkTime } from "@/components/UkTime";
import { itemLabel } from "@/lib/homework/status";
import type { StudentItem } from "@/lib/homework/types";

/**
 * The teacher's "Student status" section for a homework or a test. `markGate` "afterOwnEnd" (tests)
 * shows the mark form only once the student's own end has passed, judged against the server-read `nowMs`.
 */
export function StudentStatusList(
  props: { students: StudentItem[] } & ({ markGate: "always" } | { markGate: "afterOwnEnd"; nowMs: number }),
) {
  const { students } = props;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Student status</h2>
      <ul className="mt-2 text-sm">
        {students.map((s) => (
          <li key={s.studentId} aria-label={s.studentName} className="mb-3">
            {s.studentName}
            {s.studentIsActive ? "" : " (inactive)"}: {itemLabel(s)}
            {s.submissionId && (
              <div className="mt-1">
                <p>
                  Submitted {s.submittedAt && <UkTime at={s.submittedAt} teacher />}
                </p>
                {s.isMarked && s.markedAt && (
                  <p>
                    Marked <UkTime at={s.markedAt} teacher />
                  </p>
                )}
                {props.markGate === "always" || props.nowMs >= Date.parse(s.effectiveDueAt) ? (
                  <MarkForm item={s} />
                ) : (
                  <p>Mark after the test ends.</p>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
