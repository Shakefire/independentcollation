"use client";

import { useState } from "react";
import type { PublicEvidenceItem } from "@election/api-contracts";
import {
  AlertCircleIcon,
  ExternalLinkIcon,
  FileTextIcon,
  MaximizeIcon,
  RefreshCwIcon,
  XIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/icons/lucide-public";
import { apiBaseUrl } from "@/lib/api";
import { formatDateTime } from "@/lib/public-api";

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function EvidenceViewer({
  items,
  includePublicEvidence,
  pollingUnitLabel,
}: {
  items: PublicEvidenceItem[];
  includePublicEvidence: boolean;
  pollingUnitLabel: string;
}) {
  const apiBase = apiBaseUrl();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [imgState, setImgState] = useState<"loading" | "loaded" | "error">("loading");
  const [retryKey, setRetryKey] = useState(0);

  const active = items[selectedIndex] ?? items[0] ?? null;
  const directSrc = active
    ? `${apiBase}${active.downloadPath}${active.downloadPath.includes("?") ? "&" : "?"}redirect=1${
        retryKey > 0 ? `&r=${retryKey}` : ""
      }`
    : null;

  function adjustZoom(delta: number) {
    setZoom((prev) => Math.min(250, Math.max(75, prev + delta)));
  }

  return (
    <section
      aria-labelledby="ec8a-evidence-heading"
      className="rounded border border-line bg-white p-4 sm:p-5"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 id="ec8a-evidence-heading" className="text-base font-semibold text-ink">
            Polling-Unit Result Sheet (Form EC8A)
          </h3>
          <p className="mt-1 text-xs text-muted">
            Verified Form EC8A image published specifically for {pollingUnitLabel}. Declaration
            videos are never exposed automatically on the public portal.
          </p>
        </div>
        {active && directSrc ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustZoom(-25)}
              disabled={zoom <= 75}
              aria-label="Zoom out"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded border border-line bg-white text-ink hover:bg-surface disabled:opacity-40"
            >
              <ZoomOutIcon size={15} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              className="inline-flex min-h-9 items-center rounded border border-line bg-surface px-2.5 text-xs font-semibold text-ink"
              title="Reset zoom"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(25)}
              disabled={zoom >= 250}
              aria-label="Zoom in"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded border border-line bg-white text-ink hover:bg-surface disabled:opacity-40"
            >
              <ZoomInIcon size={15} />
            </button>
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:bg-surface"
            >
              <MaximizeIcon size={14} /> Full size
            </button>
            <a
              href={directSrc}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded bg-pine px-3 text-xs font-semibold text-white hover:bg-[#183c2e]"
            >
              Open original <ExternalLinkIcon size={13} />
            </a>
          </div>
        ) : null}
      </div>

      {!includePublicEvidence ? (
        <div className="mt-4 flex items-start gap-3 rounded border border-line bg-surface p-4 text-sm">
          <FileTextIcon size={18} className="mt-0.5 text-muted" />
          <div>
            <p className="font-semibold text-ink">Public EC8A image release is not enabled</p>
            <p className="mt-0.5 text-xs text-muted">
              The published vote totals above are official for this publication, but EC8A result
              sheet images were not enabled for public viewing on this contest.
            </p>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-4 flex items-start gap-3 rounded border border-line bg-surface p-4 text-sm">
          <FileTextIcon size={18} className="mt-0.5 text-muted" />
          <div>
            <p className="font-semibold text-ink">No verified EC8A image available</p>
            <p className="mt-0.5 text-xs text-muted">
              No verified Form EC8A document has been attached and verified for this polling unit
              yet.
            </p>
          </div>
        </div>
      ) : active && directSrc ? (
        <div className="mt-4 space-y-3">
          {items.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              {items.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedIndex(idx);
                    setZoom(100);
                    setImgState("loading");
                  }}
                  className={`min-h-9 rounded border px-3 text-xs font-semibold ${
                    idx === selectedIndex
                      ? "border-pine bg-pine text-white"
                      : "border-line bg-white text-ink hover:bg-surface"
                  }`}
                >
                  Sheet {idx + 1}: {item.originalFilename}
                </button>
              ))}
            </div>
          ) : null}

          <div className="overflow-auto rounded border border-line bg-surface p-3">
            {imgState === "loading" ? (
              <p className="py-6 text-center text-xs text-muted">Loading verified EC8A sheet...</p>
            ) : null}

            {imgState === "error" ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <AlertCircleIcon size={20} className="text-muted" />
                <p className="text-sm font-semibold text-ink">Unable to render EC8A image inline</p>
                <p className="max-w-md text-xs text-muted">
                  The image could not be previewed in-page. Retry loading or open the verified file
                  directly in a new tab.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setImgState("loading");
                      setRetryKey((k) => k + 1);
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded border border-line bg-white px-3 text-xs font-semibold text-ink hover:bg-surface"
                  >
                    <RefreshCwIcon size={13} /> Retry preview
                  </button>
                  <a
                    href={directSrc}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded bg-pine px-3 text-xs font-semibold text-white"
                  >
                    Open original <ExternalLinkIcon size={13} />
                  </a>
                </div>
              </div>
            ) : (
              <div className="flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={directSrc}
                  src={directSrc}
                  alt={`Verified Form EC8A result sheet for ${pollingUnitLabel}`}
                  onLoad={() => setImgState("loaded")}
                  onError={() => setImgState("error")}
                  style={{ width: `${zoom}%`, maxWidth: zoom <= 100 ? "100%" : "none" }}
                  className={`rounded border border-line bg-white object-contain transition-all ${
                    imgState === "loading" ? "h-0 opacity-0" : "max-h-[640px] opacity-100"
                  }`}
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              File: <strong className="font-medium text-ink">{active.originalFilename}</strong>
              {active.fileSizeBytes ? ` (${formatFileSize(active.fileSizeBytes)})` : ""}
            </span>
            <span>Verified: {formatDateTime(active.verifiedAt)}</span>
          </div>
        </div>
      ) : null}

      {/* Full-Size Lightbox Modal */}
      {lightboxOpen && active && directSrc ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full-size Form EC8A for ${pollingUnitLabel}`}
          className="fixed inset-0 z-50 flex flex-col bg-black/85 p-3 sm:p-6"
        >
          <div className="flex items-center justify-between gap-3 pb-3 text-white">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{active.originalFilename}</p>
              <p className="truncate text-xs text-white/75">{pollingUnitLabel}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => adjustZoom(-25)}
                aria-label="Zoom out lightbox"
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded bg-white/15 text-white hover:bg-white/25"
              >
                <ZoomOutIcon size={16} />
              </button>
              <span className="text-xs font-semibold">{zoom}%</span>
              <button
                type="button"
                onClick={() => adjustZoom(25)}
                aria-label="Zoom in lightbox"
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded bg-white/15 text-white hover:bg-white/25"
              >
                <ZoomInIcon size={16} />
              </button>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close full-size viewer"
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded bg-white text-ink"
              >
                <XIcon size={16} />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto rounded bg-black/40 p-2">
            <div className="flex min-h-full items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={directSrc}
                alt={`Full-size Form EC8A for ${pollingUnitLabel}`}
                style={{ width: `${zoom}%`, maxWidth: zoom <= 100 ? "100%" : "none" }}
                className="rounded bg-white object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
