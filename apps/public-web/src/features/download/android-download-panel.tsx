"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  androidApkDownloadUrl,
  fetchAndroidReleaseMeta,
  formatBytes,
  type AndroidReleaseMeta,
} from "@/lib/android-download";

type DownloadPhase = "ready" | "downloading" | "started" | "failed";

const INSTALL_STEPS = [
  "Download the APK.",
  "Open Downloads or My Files on your Android phone.",
  "Tap Independent-Collation.apk.",
  "Allow installation from this source if Android asks.",
  "Tap Install, then Open.",
  "Sign in with the credentials your administrator gave you.",
] as const;

function triggerAnchorDownload(url: string, fileName: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function AndroidDownloadPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [meta, setMeta] = useState<AndroidReleaseMeta | null>(null);
  const [phase, setPhase] = useState<DownloadPhase>("ready");
  const startedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      startedRef.current = false;
      setPhase("ready");
      setMeta(null);
      return;
    }
    let cancelled = false;
    void fetchAndroidReleaseMeta()
      .then((next) => {
        if (!cancelled) setMeta(next);
      })
      .catch(() => {
        if (!cancelled) setMeta(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const startDownload = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    setPhase("downloading");
    try {
      triggerAnchorDownload(androidApkDownloadUrl(), "Independent-Collation.apk");
      setPhase("started");
    } catch {
      startedRef.current = false;
      setPhase("failed");
    }
  }, []);

  const downloadDirectly = useCallback(() => {
    triggerAnchorDownload(androidApkDownloadUrl(), "Independent-Collation.apk");
  }, []);

  if (!open) return null;

  const busy = phase === "downloading" || phase === "started";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 px-4 py-6 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-app-title"
    >
      <div className="w-full max-w-lg rounded border border-line bg-white shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id="download-app-title" className="text-lg font-semibold text-ink">
              Download Independent Collation
            </h2>
            <p className="mt-1 text-sm text-muted">Independent Collation Field App · Android</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-line text-sm text-muted hover:text-ink"
            aria-label="Close download panel"
          >
            Close
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          <p className="text-sm text-muted">
            This application is for Android. Downloading the file does not install it.
          </p>
          {meta ? (
            <p className="text-sm text-ink">
              Version {meta.versionName} · {formatBytes(meta.byteSize)}
            </p>
          ) : null}

          <button
            type="button"
            onClick={startDownload}
            disabled={busy}
            className="inline-flex min-h-11 w-full items-center justify-center rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-[#183c2e] disabled:opacity-70"
            aria-live="polite"
          >
            {phase === "downloading"
              ? "Downloading Independent Collation..."
              : phase === "started"
                ? "Download started"
                : phase === "failed"
                  ? "Download APK"
                  : "Download APK"}
          </button>

          {phase === "started" ? (
            <p className="text-sm text-ink">
              The download should be starting in your browser. If it does not, use Download directly.
            </p>
          ) : null}
          {phase === "failed" ? (
            <p className="text-sm text-danger" role="alert">
              The download did not start. Use Download directly to try again.
            </p>
          ) : null}
          {phase === "started" || phase === "failed" ? (
            <button
              type="button"
              onClick={downloadDirectly}
              className="text-sm font-semibold text-pine underline"
            >
              Download directly
            </button>
          ) : null}

          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            {INSTALL_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
