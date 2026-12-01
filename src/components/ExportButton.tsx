"use client";

import { useState } from "react";
import { strToU8, zipSync } from "fflate";
import { exportFileName, itemsCsv, profileCsv, zipPath } from "@/lib/export/build";
import { mapStudentItem, type ItemRow } from "@/lib/homework/map";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { useHydrated } from "@/lib/ui/useHydrated";
import { alertError } from "@/lib/ui/styles";

const ITEM_COLUMNS =
  "assignment_id, student_id, student_name, kind, title, max_marks, visible_from, effective_opens_at, effective_due_at, action_state, is_excused, has_submission, is_late, is_marked, submitted_at, submission_name, submission_path, revision, submission_id, mark, feedback, marked_at, score_pct, solution_unlocked_for_all, student_is_active";

async function buildZip(studentId: string, username: string): Promise<{ blob: Blob; name: string }> {
  const supabase = createBrowserSupabase();
  const { data: p, error: pErr } = await supabase
    .from("profiles")
    .select("username, display_name, is_active, joined_at, last_seen_at, deactivated_at")
    .eq("id", studentId)
    .single();
  if (pErr || !p) throw new Error("profile");
  const { data: rows, error: iErr } = await supabase
    .from("student_items")
    .select(ITEM_COLUMNS)
    .eq("student_id", studentId)
    .order("effective_due_at");
  if (iErr) throw new Error("items");
  const items = ((rows ?? []) as unknown as ItemRow[]).map(mapStudentItem);

  const files: Record<string, Uint8Array> = {};
  const paths = new Map<string, string>();
  const taken = new Set<string>();
  for (const [n, item] of items.entries()) {
    if (!item.hasSubmission || !item.submissionPath) continue;
    const { data: signed, error } = await supabase.storage.from("submissions").createSignedUrl(item.submissionPath, 60);
    if (error || !signed) throw new Error("sign");
    const res = await fetch(signed.signedUrl);
    if (!res.ok) throw new Error("download");
    const zp = zipPath(n + 1, item.title, item.submissionName ?? "file", taken);
    files[zp] = new Uint8Array(await res.arrayBuffer());
    paths.set(item.assignmentId, zp);
  }

  files["profile.csv"] = strToU8(
    profileCsv({
      username: p.username ?? username,
      displayName: p.display_name,
      joinedAt: p.joined_at,
      lastSeenAt: p.last_seen_at,
      isActive: p.is_active,
      deactivatedAt: p.deactivated_at,
    }),
  );
  files["items.csv"] = strToU8(itemsCsv(items, paths));
  const zipped = zipSync(files, { level: 0 });
  return {
    blob: new Blob([zipped as BlobPart], { type: "application/zip" }),
    name: exportFileName(username, new Date()),
  };
}

export function ExportButton({
  studentId,
  username,
  label = "Export data",
  className,
  onBusyChange,
}: {
  studentId: string;
  username: string;
  label?: string;
  className?: string;
  /** Told when an export starts and ends (e.g. so Delete stays disabled meanwhile). */
  onBusyChange?: (busy: boolean) => void;
}) {
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run() {
    setBusy(true);
    onBusyChange?.(true);
    setFailed(false);
    try {
      const { blob, name } = await buildZip(studentId, username);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <>
      <button type="button" disabled={!hydrated || busy} className={className} onClick={run}>
        {busy ? "Preparing export…" : label}
      </button>
      {failed && (
        <span role="alert" className={`text-sm ${alertError}`}>
          The export failed. Please try again.
        </span>
      )}
    </>
  );
}
