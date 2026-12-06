"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  PoliticalPartyDto,
  PoliticalPartyParticipation,
  UpdatePoliticalPartyRequest,
} from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { DefinitionList, DetailSection } from "@/components/ui/detail-section";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FileUpload } from "@/components/ui/file-upload";
import { Input } from "@/components/ui/input";
import { PageLoading } from "@/components/ui/loading";
import { StatusBadge } from "@/components/ui/status-badge";
import { TextareaField } from "@/components/ui/textarea-field";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatBytes, formatDateTime } from "@/lib/format";

export function PartyDetailPage({ partyId }: { partyId: string }) {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [party, setParty] = useState<PoliticalPartyDto | null>(null);
  const [participation, setParticipation] = useState<PoliticalPartyParticipation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [acronym, setAcronym] = useState("");
  const [description, setDescription] = useState("");
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [partyData, participationData] = await Promise.all([
        adminApi<PoliticalPartyDto>(`parties/${partyId}`),
        adminApi<PoliticalPartyParticipation>(`parties/${partyId}/participations`),
      ]);
      setParty(partyData);
      setParticipation(participationData);
      setName(partyData.name);
      setAcronym(partyData.acronym);
      setDescription(partyData.description ?? "");
    } catch (err) {
      setError(adminErrorMessage(err));
      setParty(null);
    } finally {
      setLoading(false);
    }
  }, [partyId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveEdits() {
    if (!party || pending) return;
    setPending(true);
    try {
      const body: UpdatePoliticalPartyRequest = {
        name: name.trim(),
        acronym: acronym.trim(),
        description: description.trim() || null,
      };
      const updated = await adminApi<PoliticalPartyDto>(`parties/${party.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setParty(updated);
      setEditing(false);
      showSuccess("Party details updated.");
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function toggleStatus() {
    if (!party || pending) return;
    setPending(true);
    try {
      const path =
        party.status === "ACTIVE"
          ? `parties/${party.id}/deactivate`
          : `parties/${party.id}/activate`;
      const updated = await adminApi<PoliticalPartyDto>(path, { method: "POST" });
      setParty(updated);
      showSuccess(updated.status === "ACTIVE" ? "Party activated." : "Party deactivated.");
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function uploadLogo(file: File | null) {
    if (!party || !file) return;
    setPending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("logo", file);
      const response = await fetch(`/api/backend/parties/${party.id}/logo`, {
        method: "POST",
        body: form,
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          body && typeof body === "object" && "error" in body
            ? (body as { error: { message?: string } }).error.message ?? "Logo upload failed."
            : "Logo upload failed.",
        );
      }
      setParty((body as { data: PoliticalPartyDto }).data);
      showSuccess("Party logo uploaded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Logo upload failed.");
    } finally {
      setPending(false);
    }
  }

  if (loading) return <PageLoading label="Loading party..." />;
  if (error && !party) {
    return (
      <ErrorState
        title="Party not found"
        message={error}
        onRetry={() => router.push("/dashboard/parties")}
      />
    );
  }
  if (!party) return null;

  return (
    <div>
      <PageHeader
        title={party.name}
        description={party.acronym}
        actions={
          <Button type="button" variant="secondary" onClick={() => void toggleStatus()} disabled={pending}>
            {party.status === "ACTIVE" ? "Deactivate" : "Activate"}
          </Button>
        }
      />

      {error ? (
        <p className="mb-4 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <DetailSection title="Party details">
        {editing ? (
          <div className="grid max-w-xl gap-4">
            <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="Acronym" value={acronym} onChange={(e) => setAcronym(e.target.value)} />
            <TextareaField
              label="Description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <div className="flex gap-2">
              <Button type="button" onClick={() => void saveEdits()} disabled={pending}>
                Save
              </Button>
              <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <>
            <DefinitionList
              items={[
                { label: "Name", value: party.name },
                { label: "Acronym", value: party.acronym },
                { label: "Status", value: <StatusBadge status={party.status} /> },
                { label: "Description", value: party.description ?? "—" },
                { label: "Created", value: formatDateTime(party.createdAt) },
                { label: "Updated", value: formatDateTime(party.updatedAt) },
              ]}
            />
            <div className="mt-4">
              <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
                Edit details
              </Button>
            </div>
          </>
        )}
      </DetailSection>

      <DetailSection title="Logo">
        <DefinitionList
          items={[
            { label: "Present", value: party.logo.present ? "Yes" : "No" },
            { label: "Type", value: party.logo.contentType ?? "—" },
            { label: "Size", value: formatBytes(party.logo.byteSize) },
            { label: "Uploaded", value: formatDateTime(party.logo.uploadedAt) },
          ]}
        />
        <div className="mt-4 max-w-md">
          <FileUpload
            label="Upload or replace logo"
            onFileChange={(file) => void uploadLogo(file)}
          />
        </div>
      </DetailSection>

      <DetailSection title="Election participation">
        <p className="mb-3 text-sm text-muted">{participation?.message}</p>
        {!participation?.items.length ? (
          <EmptyState
            title="No participation yet"
            message="Assign this party to contests from election configuration."
          />
        ) : (
          <DataTable
            rows={participation.items.map((item, index) => ({
              id: `${item.electionId}-${item.contestId ?? index}`,
              ...item,
            }))}
            columns={[
              { key: "election", header: "Election", render: (row) => row.electionName },
              { key: "contest", header: "Contest", render: (row) => row.contestName ?? "—" },
            ]}
          />
        )}
      </DetailSection>
    </div>
  );
}
