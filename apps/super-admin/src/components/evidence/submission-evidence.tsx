"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  EvidenceDownloadResponse,
  EvidenceDto,
  EvidenceListResponse,
  EvidenceType,
} from "@election/api-contracts";
import { Button } from "@/components/ui/button";
import { DetailSection } from "@/components/ui/detail-section";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";
import { StatusBadge } from "@/components/ui/status-badge";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatBytes, formatDateTime } from "@/lib/format";

const categoryLabels: Record<EvidenceType, string> = {
  EC8A_IMAGE: "EC8A result sheet",
  DECLARATION_VIDEO: "Declaration video",
  SUPPORTING_DOCUMENT: "Supporting document",
};

function EvidenceCard({
  item,
  onOpen,
}: {
  item: EvidenceDto;
  onOpen: (item: EvidenceDto) => void;
}) {
  return (
    <div className="border border-line p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-ink">{categoryLabels[item.evidenceType]}</p>
          <p className="mt-1 text-sm text-muted">{item.originalFilename}</p>
        </div>
        <StatusBadge status={item.verificationStatus} />
      </div>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">Upload status</dt>
          <dd>{item.uploadStatus}</dd>
        </div>
        <div>
          <dt className="text-muted">Size</dt>
          <dd>{formatBytes(item.fileSizeBytes)}</dd>
        </div>
        <div>
          <dt className="text-muted">Uploaded</dt>
          <dd>{formatDateTime(item.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-muted">Verified</dt>
          <dd>{formatDateTime(item.verifiedAt)}</dd>
        </div>
      </dl>
      {item.rejectedReason ? (
        <p className="mt-3 text-sm text-danger">Verification failure: {item.rejectedReason}</p>
      ) : null}
      <div className="mt-4">
        <Button type="button" variant="secondary" onClick={() => onOpen(item)}>
          View / download
        </Button>
      </div>
    </div>
  );
}

export function SubmissionEvidence({ submissionId }: { submissionId: string }) {
  const [data, setData] = useState<EvidenceListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [viewerType, setViewerType] = useState<string>("");
  const [viewerError, setViewerError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await adminApi<EvidenceListResponse>(`evidence/submissions/${submissionId}`));
    } catch (err) {
      setError(adminErrorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [submissionId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openEvidence(item: EvidenceDto) {
    setViewerError(null);
    setViewerUrl(null);
    try {
      const authz = await adminApi<EvidenceDownloadResponse>(`evidence/${item.id}/download`);
      if (authz.downloadUrl) {
        setViewerUrl(authz.downloadUrl);
        setViewerType(authz.contentType);
        return;
      }
      // Fall back to authenticated proxy stream.
      setViewerUrl(`/api/backend/evidence/${item.id}/download`);
      setViewerType(item.mimeType ?? "application/octet-stream");
    } catch (err) {
      setViewerError(adminErrorMessage(err));
    }
  }

  if (loading) return <PageLoading label="Loading evidence..." />;
  if (error) {
    return <ErrorState title="Unable to load evidence" message={error} onRetry={() => void load()} />;
  }
  if (!data) return null;

  const images = data.items.filter((item) => item.evidenceType === "EC8A_IMAGE");
  const videos = data.items.filter((item) => item.evidenceType === "DECLARATION_VIDEO");
  const documents = data.items.filter((item) => item.evidenceType === "SUPPORTING_DOCUMENT");

  return (
    <DetailSection title="Evidence">
      <p className="mb-3 text-sm text-muted">
        Evidence completeness: <strong>{data.evidenceStatus}</strong>
        {data.evidenceComplete ? " · mandatory evidence verified" : " · mandatory evidence incomplete"}
      </p>
      {data.items.length === 0 ? (
        <EmptyState title="No evidence attached" message="Evidence appears after officers complete uploads." />
      ) : (
        <div className="space-y-4">
          {[...images, ...videos, ...documents].map((item) => (
            <EvidenceCard key={item.id} item={item} onOpen={(entry) => void openEvidence(entry)} />
          ))}
        </div>
      )}
      {viewerError ? (
        <p className="mt-4 text-sm text-danger" role="alert">
          {viewerError}
        </p>
      ) : null}
      {viewerUrl ? (
        <div className="mt-4 border border-line p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-ink">Secure evidence viewer</p>
            <Button type="button" variant="secondary" onClick={() => setViewerUrl(null)}>
              Close
            </Button>
          </div>
          {viewerType.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={viewerUrl} alt="Evidence" className="max-h-[70vh] w-full object-contain" />
          ) : viewerType.startsWith("video/") ? (
            <video src={viewerUrl} controls className="max-h-[70vh] w-full" />
          ) : (
            <a href={viewerUrl} className="font-semibold text-pine hover:underline" target="_blank" rel="noreferrer">
              Open / download evidence
            </a>
          )}
          <p className="mt-2 text-xs text-muted">
            Access uses short-lived authorized URLs. Permanent public object URLs are not exposed.
          </p>
        </div>
      ) : null}
    </DetailSection>
  );
}
