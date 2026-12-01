"use client";

import { useState } from "react";
import { signedDownloadUrl } from "@/lib/files/download";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { alertError, buttonClass } from "@/lib/ui/styles";

export function DownloadButton({
  bucket,
  objectPath,
  downloadName,
  label = "Download",
  onDownload,
}: {
  bucket: string;
  objectPath: string;
  downloadName: string;
  label?: string;
  onDownload?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={busy}
        className={buttonClass}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const r = await signedDownloadUrl(createBrowserSupabase(), bucket, objectPath, downloadName);
          setBusy(false);
          if (r.ok) {
            onDownload?.();
            window.location.assign(r.url);
          }
          else setError(r.message);
        }}
      >
        {label}
      </button>
      {error && (
        <span role="alert" className={`text-sm ${alertError}`}>
          {error}
        </span>
      )}
    </span>
  );
}
