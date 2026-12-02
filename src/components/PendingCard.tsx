import { DownloadButton } from "@/components/DownloadButton";
import { StatusTag } from "@/components/ui/StatusTag";
import { Card } from "@/components/ui/Card";
import { LinkButton } from "@/components/ui/Button";
import { BUCKET } from "@/lib/files/rules";
import type { FileRow } from "@/lib/files/types";
import type { StudentItem } from "@/lib/homework/types";
import { dueLabel } from "@/lib/time/uk";
import { breakText, monoText } from "@/lib/ui/styles";

export function PendingCard({ item, file, now }: { item: StudentItem; file?: FileRow; now: Date }) {
  const late = item.actionState === "missed";
  return (
    <Card as="li" tone="raised">
      <span className={`block font-display text-xl font-extrabold tracking-[-0.02em] ${breakText}`}>{item.title}</span>
      <span className={`mt-1 flex flex-wrap items-center gap-2 ${monoText}`}>
        {late ? (
          <StatusTag kind="late">LATE, {dueLabel(new Date(item.effectiveDueAt), now)}</StatusTag>
        ) : (
          <>
            <StatusTag kind="open">To do</StatusTag>
            <span>{dueLabel(new Date(item.effectiveDueAt), now)}</span>
          </>
        )}
      </span>
      <span className="mt-3 flex flex-wrap items-center gap-2">
        {file && <DownloadButton bucket={BUCKET.question} objectPath={file.objectPath} downloadName={file.originalName} />}
        <LinkButton href={`/homework/${item.assignmentId}#your-work`}>Upload</LinkButton>
      </span>
    </Card>
  );
}
