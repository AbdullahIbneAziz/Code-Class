"use client";

import { ErrorPanel } from "@/components/ErrorPanel";

export default function TeacherError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorPanel error={error} retry={retry} home="/teacher" />;
}
