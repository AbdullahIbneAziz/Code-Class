import { UkTime } from "@/components/UkTime";
import { markText } from "@/lib/marking/format";
import type { StudentItem } from "@/lib/homework/types";
import { Card } from "@/components/ui/Card";
import { breakText, monoText, muted, sectionTitle } from "@/lib/ui/styles";

/** The student's mark and the teacher's comment; renders nothing until marked. */
export function YourMark({ item }: { item: StudentItem }) {
  if (!item.isMarked || item.mark === null) return null;
  return (
    <section id="your-mark" className="mt-6" aria-labelledby="your-mark-heading">
      <h2 id="your-mark-heading" className={sectionTitle}>
        Your mark
      </h2>
      <Card tone="highlight" className="mt-3">
        <p className="font-mono text-4xl font-bold">{markText(item.mark, item.maxMarks)}</p>
        {item.markedAt && (
          <p className={`mt-1 ${monoText} ${muted}`}>
            Marked <UkTime at={item.markedAt} />
          </p>
        )}
        {item.feedback && (
          <>
            <h3 className="mt-4 font-display text-lg font-extrabold">Teacher&apos;s comment</h3>
            <p className={`mt-1 whitespace-pre-wrap ${breakText}`}>{item.feedback}</p>
          </>
        )}
      </Card>
    </section>
  );
}
