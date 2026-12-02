import { ExceptionForm } from "@/components/ExceptionForm";
import { ItemStatusTag } from "@/components/ItemStatus";
import { MarkForm } from "@/components/MarkForm";
import { UkTime } from "@/components/UkTime";
import { Card } from "@/components/ui/Card";
import { breakText, muted } from "@/lib/ui/styles";
import type { StudentItem, TeacherHomeworkDetail } from "@/lib/homework/types";

/** Which item the per-student exception forms act on; omit to show the list without them. */
type Exceptions = { assignmentId: string; kind: "homework" | "test"; overrides: TeacherHomeworkDetail["overrides"] };

/**
 * The teacher's "Student status" section for a homework or a test. `markGate` "afterOwnEnd" (tests)
 * shows the mark form only once the student's own end has passed, judged against the server-read `nowMs`.
 */
export function StudentStatusList(
  props: { students: StudentItem[]; exceptions?: Exceptions } & ({ markGate: "always" } | { markGate: "afterOwnEnd"; nowMs: number }),
) {
  const { students, exceptions } = props;
  return (
    <Card as="section">
      <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Student status</h2>
      {students.length === 0 && <p className={`mt-2 ${muted}`}>No students assigned yet.</p>}
      <ul className="mt-3 flex flex-col gap-3">
        {students.map((s) => (
          <li
            key={s.studentId}
            aria-label={s.studentName}
            className={`rounded-[14px] border-2 border-outline bg-page p-3 text-sm ${breakText}`}
          >
            <span className="font-display text-base font-bold">
              {s.studentName}
              {s.studentIsActive ? "" : " (inactive)"}:
            </span>{" "}
            <ItemStatusTag item={s} />
            {exceptions?.overrides[s.studentId] && (
              <p className={`mt-2 ${muted}`}>
                {exceptions.kind === "test" ? (
                  <>
                    Exception: starts <UkTime at={s.effectiveOpensAt} teacher /> · ends <UkTime at={s.effectiveDueAt} teacher />
                  </>
                ) : (
                  <>
                    Exception: deadline <UkTime at={s.effectiveDueAt} teacher />
                  </>
                )}
              </p>
            )}
            {s.submissionId && (
              <div className="mt-2">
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
                  <p className="mt-1 font-semibold">Mark after the test ends.</p>
                )}
              </div>
            )}
            {exceptions && (
              <ExceptionForm
                assignmentId={exceptions.assignmentId}
                studentId={s.studentId}
                kind={exceptions.kind}
                current={{
                  opensOverride: exceptions.overrides[s.studentId]?.opensOverride ?? null,
                  dueOverride: exceptions.overrides[s.studentId]?.dueOverride ?? null,
                  excused: s.isExcused,
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
