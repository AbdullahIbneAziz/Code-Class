"use client";

import { ErrorPanel } from "@/components/ErrorPanel";
import { pageWrap } from "@/lib/ui/styles";

export default function StudentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorPanel error={error} retry={retry} home="/" className={pageWrap} />;
}
