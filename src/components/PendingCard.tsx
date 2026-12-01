import Link from "next/link";
import { DownloadButton } from "@/components/DownloadButton";
import { BUCKET } from "@/lib/files/rules";
import type { FileRow } from "@/lib/files/types";
import type { StudentItem } from "@/lib/homework/types";
import { dueLabel } from "@/lib/time/uk";
import { breakText, buttonClass, cardClass } from "@/lib/ui/styles";

export function PendingCard({ item, file, now }: { item: StudentItem; file?: FileRow; now: Date }) {
  return (
    <li className={cardClass}>
      <span className={`block text-lg font-semibold ${breakText}`}>{item.title}</span>
      <span className="block text-sm">
        {item.actionState === "missed" ? "LATE, " : ""}
        {dueLabel(new Date(item.effectiveDueAt), now)}
      </span>
      <span className="mt-3 flex flex-wrap items-center gap-2">
        {file && <DownloadButton bucket={BUCKET.question} objectPath={file.objectPath} downloadName={file.originalName} />}
        <Link
          href={`/homework/${item.assignmentId}#your-work`}
          className={buttonClass}
        >
          Upload
        </Link>
      </span>
    </li>
  );
}
