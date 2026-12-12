"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  androidApkDownloadUrl,
  fetchAndroidReleaseMeta,
  formatBytes,
  type AndroidReleaseMeta,
  type DownloadPhase,
} from "@/lib/android-download";

const INSTALL_STEPS = [
  {
    title: "Open your Downloads folder",
    body: "On your phone, open the Files or My Files application and select Downloads.",
  },
  {
    title: "Find the downloaded app",
    body: "Look for Independent-Collation.apk and tap it.",
  },
  {
    title: "Allow installation if prompted",
    body: "If Android displays a security message, select Settings and allow installation from this source (usually your browser).",
  },
  {
    title: "Install the application",
    body: "Return to the installation screen and tap Install. A completed file download is not the same as a completed installation.",
  },
  {
    title: "Open Independent Collation",
    body: "Tap Open and sign in with the account provided by your administrator.",
  },
] as const;

function statusCopy(phase: DownloadPhase, progressPct: number | null): string {
  switch (phase) {
    case "idle":
      return "Ready when you are.";
    case "preparing":
      return "Preparing download…";
    case "started":
      return "Download started.";
    case "downloading":
      return progressPct == null
        ? "Downloading…"
        : `Downloading… ${progressPct}%`;
    case "completed":
      return "Download complete. Open the APK on an Android phone to install.";
    case "failed":
      return "Download failed. Check your connection and try again.";
  }
}

export function AndroidDownloadPanel({
  open,
  onClose,
  autoStart = false,
}: {
  open: boolean;
  onClose: () => void;
  autoStart?: boolean;
}) {
  const [meta, setMeta] = useState<AndroidReleaseMeta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [phase, setPhase] = useState<DownloadPhase>("idle");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);
  const objectUrlRef = useRef<string | null>(null);

  const cleanupObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      startedRef.current = false;
      setPhase("idle");
      setProgressPct(null);
      setError(null);
      cleanupObjectUrl();
      return;
    }
    let cancelled = false;
    void (async () => {
      setMetaError(null);
      try {
        const next = await fetchAndroidReleaseMeta();
        if (!cancelled) setMeta(next);
      } catch (err) {
        if (!cancelled) {
          setMeta(null);
          setMetaError(err instanceof Error ? err.message : "Unable to load release details.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, cleanupObjectUrl]);

  const runDownload = useCallback(async () => {
    cleanupObjectUrl();
    setError(null);
    setProgressPct(null);
    setPhase("preparing");
    try {
      const response = await fetch(androidApkDownloadUrl(), {
        cache: "no-store",
        credentials: "omit",
      });
      if (!response.ok) {
        throw new Error("The Android app file could not be downloaded.");
      }
      setPhase("started");

      const total = Number(response.headers.get("content-length") || 0);
      const reader = response.body?.getReader();
      if (!reader) {
        const blob = await response.blob();
        if (blob.size === 0) throw new Error("The downloaded file was empty.");
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        triggerAnchorDownload(url, "Independent-Collation.apk");
        setPhase("completed");
        return;
      }

      const chunks: Uint8Array[] = [];
      let received = 0;
      let measurable = total > 0;
      setPhase(measurable ? "downloading" : "started");

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.length;
          if (measurable) {
            setProgressPct(Math.min(99, Math.round((received / total) * 100)));
            setPhase("downloading");
          } else if (received > 0) {
            setPhase("downloading");
          }
        }
      }

      if (received === 0) throw new Error("The downloaded file was empty.");
      // Copy into one ArrayBuffer-backed view. Stream chunks are
      // Uint8Array<ArrayBufferLike>, which the DOM Blob constructor rejects.
      const fileBytes = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        fileBytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const blob = new Blob([fileBytes], {
        type: "application/vnd.android.package-archive",
      });
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      triggerAnchorDownload(url, "Independent-Collation.apk");
      if (measurable) setProgressPct(100);
      setPhase("completed");
    } catch (err) {
      setPhase("failed");
      setError(err instanceof Error ? err.message : "Download failed.");
    }
  }, [cleanupObjectUrl]);

  useEffect(() => {
    if (!open || !autoStart || startedRef.current || metaError) return;
    if (!meta) return;
    startedRef.current = true;
    void runDownload();
  }, [open, autoStart, meta, metaError, runDownload]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 px-4 py-6 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-app-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded border border-line bg-white shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id="download-app-title" className="text-lg font-semibold text-ink">
              Download Independent Collation
            </h2>
            <p className="mt-1 text-sm text-muted">
              Independent Collation Field App · Android application · APK
            </p>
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

        <div className="space-y-5 px-5 py-5">
          {metaError ? (
            <p className="rounded border border-danger/30 bg-[#fee4e2] px-3 py-2 text-sm text-danger" role="alert">
              {metaError}
            </p>
          ) : null}

          {meta ? (
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-muted">Version</dt>
                <dd className="font-medium text-ink">{meta.versionName}</dd>
              </div>
              <div>
                <dt className="text-muted">Size</dt>
                <dd className="font-medium text-ink">{formatBytes(meta.byteSize)}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted">Package</dt>
                <dd className="font-mono text-xs text-ink">{meta.packageId}</dd>
              </div>
            </dl>
          ) : null}

          <section aria-live="polite">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Download status
            </h3>
            <p className="mt-2 text-base font-semibold text-ink">
              {statusCopy(phase, progressPct)}
            </p>
            {phase === "downloading" && progressPct != null ? (
              <div
                className="mt-3 h-2 overflow-hidden rounded bg-[#f3f4f6]"
                role="progressbar"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="h-full bg-pine transition-[width]" style={{ width: `${progressPct}%` }} />
              </div>
            ) : null}
            {error ? (
              <p className="mt-2 text-sm text-danger" role="alert">
                {error}
              </p>
            ) : null}
            <p className="mt-2 text-sm text-muted">
              File download completion does not mean the app is installed.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void runDownload()}
                className="inline-flex min-h-11 items-center justify-center rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-[#183c2e]"
              >
                {phase === "failed" ? "Try again" : "Download APK"}
              </button>
            </div>
            <p className="mt-3 text-sm text-muted">
              This APK is intended for Android phones. You can download it on a computer, then
              transfer Independent-Collation.apk to an Android device.
            </p>
          </section>

          <section>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              How to install the app
            </h3>
            <ol className="mt-3 space-y-3">
              {INSTALL_STEPS.map((step, index) => (
                <li key={step.title} className="text-sm text-ink">
                  <p className="font-semibold">
                    {index + 1}. {step.title}
                  </p>
                  <p className="mt-1 text-muted">{step.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded border border-line bg-[#f8faf9] px-3 py-3 text-sm text-muted">
            <p className="font-semibold text-ink">Having trouble?</p>
            <p className="mt-1">
              If Android blocks the installation, check that you downloaded the APK completely and
              enabled permission for the browser or app used to open it. Only install the official
              Independent Collation APK.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function triggerAnchorDownload(url: string, fileName: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
