"use client";

import { ErrorPanel } from "@/components/ErrorPanel";

export default function StudentError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorPanel error={error} retry={retry} home="/" />;
}
