"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type {
  CreateUserExportRequest,
  ExportableRole,
  GeoLgaDto,
  GeoPollingUnitDto,
  GeoStateDto,
  GeoWardDto,
  UserExportAccountFilter,
  UserExportFormat,
  UserExportPreview,
  UserExportScope,
} from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageLoading } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SelectField } from "@/components/ui/select-field";
import { defaultRoles, roleOptions, scopeOptions } from "./export-labels";

type Step = 1 | 2 | 3 | 4;

export function CreateUserExportPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialScope = (searchParams.get("scope") as UserExportScope) || "all";

  const [step, setStep] = useState<Step>(1);
  const [scope, setScope] = useState<UserExportScope>(initialScope);
  const [stateId, setStateId] = useState("");
  const [lgaId, setLgaId] = useState("");
  const [wardId, setWardId] = useState("");
  const [pollingUnitId, setPollingUnitId] = useState("");
  const [roles, setRoles] = useState<ExportableRole[]>(defaultRoles(initialScope));
  const [accountStatus, setAccountStatus] = useState<UserExportAccountFilter>("all");
  const [states, setStates] = useState<GeoStateDto[]>([]);
  const [lgas, setLgas] = useState<GeoLgaDto[]>([]);
  const [wards, setWards] = useState<GeoWardDto[]>([]);
  const [units, setUnits] = useState<GeoPollingUnitDto[]>([]);
  const [preview, setPreview] = useState<UserExportPreview | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [format, setFormat] = useState<UserExportFormat>("xlsx");
  const [fileName, setFileName] = useState("");
  const [issuePasswords, setIssuePasswords] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingGeo, setLoadingGeo] = useState(true);

  useEffect(() => {
    void (async () => {
      setLoadingGeo(true);
      try {
        const response = await fetch("/api/geography/states");
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error?.message ?? "Unable to load states.");
        setStates(body.data.items ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load geography.");
      } finally {
        setLoadingGeo(false);
      }
    })();
  }, []);

  useEffect(() => {
    setRoles(defaultRoles(scope));
    setStateId("");
    setLgaId("");
    setWardId("");
    setPollingUnitId("");
  }, [scope]);

  useEffect(() => {
    setLgaId("");
    setWardId("");
    setPollingUnitId("");
    if (!stateId) {
      setLgas([]);
      return;
    }
    void (async () => {
      const response = await fetch(`/api/geography/lgas?stateId=${encodeURIComponent(stateId)}`);
      const body = await response.json();
      if (response.ok) setLgas(body.data.items ?? []);
    })();
  }, [stateId]);

  useEffect(() => {
    setWardId("");
    setPollingUnitId("");
    if (!lgaId) {
      setWards([]);
      return;
    }
    void (async () => {
      const response = await fetch(`/api/geography/wards?lgaId=${encodeURIComponent(lgaId)}`);
      const body = await response.json();
      if (response.ok) setWards(body.data.items ?? []);
    })();
  }, [lgaId]);

  useEffect(() => {
    setPollingUnitId("");
    if (!wardId) {
      setUnits([]);
      return;
    }
    void (async () => {
      const response = await fetch(
        `/api/geography/polling-units?wardId=${encodeURIComponent(wardId)}`,
      );
      const body = await response.json();
      if (response.ok) setUnits(body.data.items ?? []);
    })();
  }, [wardId]);

  const eligibleRoleOptions = useMemo(
    () => roleOptions.filter((item) => defaultRoles(scope).includes(item.value)),
    [scope],
  );

  async function loadPreview(nextPage = 1, nextSearch = search) {
    setBusy(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        scope,
        accountStatus,
        page: String(nextPage),
        pageSize: "20",
      });
      if (stateId) params.set("stateId", stateId);
      if (lgaId) params.set("lgaId", lgaId);
      if (wardId) params.set("wardId", wardId);
      if (pollingUnitId) params.set("pollingUnitId", pollingUnitId);
      if (roles.length) params.set("roles", roles.join(","));
      if (nextSearch.trim()) params.set("search", nextSearch.trim());
      const response = await fetch(`/api/user-exports/preview?${params}`);
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message ?? "Unable to preview users.");
      setPreview(body.data);
      setPage(nextPage);
      if (!fileName) {
        const date = new Date().toISOString().slice(0, 10);
        const slug = (body.data.geographyLabel as string)
          .toLowerCase()
          .replaceAll(/[^a-z0-9]+/g, "_")
          .replaceAll(/^_|_$/g, "")
          .slice(0, 40);
        setFileName(
          `${scope === "all" ? "national_users" : `${slug || "users"}_users`}_${date}.${format}`,
        );
      }
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to preview users.");
    } finally {
      setBusy(false);
    }
  }

  async function generate(confirmed = false) {
    if (issuePasswords && !confirmed) {
      setConfirmOpen(true);
      return;
    }
    setBusy(true);
    setError(null);
    setStep(4);
    try {
      const payload: CreateUserExportRequest = {
        scope,
        stateId: stateId || null,
        lgaId: lgaId || null,
        wardId: wardId || null,
        pollingUnitId: pollingUnitId || null,
        roles,
        accountStatus,
        format,
        fileName,
        issueTemporaryPasswords: issuePasswords,
        confirmPassword: issuePasswords ? confirmPassword : undefined,
      };
      const response = await fetch("/api/user-exports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message ?? "Export failed.");
      router.push(`/dashboard/users/exports/${body.data.id}?created=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
      setStep(3);
    } finally {
      setBusy(false);
      setConfirmOpen(false);
    }
  }

  if (loadingGeo) return <PageLoading label="Loading geography..." />;

  return (
    <div>
      <PageHeader
        title="Create User Export"
        description={
          step === 1
            ? "Step 1 of 3 — Select location"
            : step === 2
              ? "Step 2 of 3 — Review users"
              : step === 3
                ? "Step 3 of 3 — Export settings"
                : "Generating user export"
        }
      />

      {error ? (
        <div className="mb-4 border border-line bg-[#fff8f6] px-4 py-3 text-sm text-ink">{error}</div>
      ) : null}

      {step === 1 ? (
        <section className="max-w-2xl space-y-4 border border-line p-5">
          <SelectField
            label="Export type"
            value={scope}
            onChange={(event) => setScope(event.target.value as UserExportScope)}
            options={scopeOptions.map((item) => ({ value: item.value, label: item.label }))}
          />
          {scope !== "all" ? (
            <SelectField
              label="Select state"
              value={stateId}
              allowEmpty
              emptyLabel="Select a state"
              onChange={(event) => setStateId(event.target.value)}
              options={states.map((item) => ({ value: item.id, label: item.name }))}
            />
          ) : null}
          {scope === "lga" || scope === "ward" || scope === "polling_unit" ? (
            <SelectField
              label="Select LGA"
              value={lgaId}
              allowEmpty
              emptyLabel="Select LGA"
              onChange={(event) => setLgaId(event.target.value)}
              options={lgas.map((item) => ({ value: item.id, label: item.name }))}
            />
          ) : null}
          {scope === "ward" || scope === "polling_unit" ? (
            <SelectField
              label="Select ward"
              value={wardId}
              allowEmpty
              emptyLabel="Select ward"
              onChange={(event) => setWardId(event.target.value)}
              options={wards.map((item) => ({ value: item.id, label: item.name }))}
            />
          ) : null}
          {scope === "polling_unit" ? (
            <SelectField
              label="Select polling unit"
              value={pollingUnitId}
              allowEmpty
              emptyLabel="Select polling unit"
              onChange={(event) => setPollingUnitId(event.target.value)}
              options={units.map((item) => ({ value: item.id, label: item.name }))}
            />
          ) : null}

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink">Include user roles</legend>
            {scope === "polling_unit" ? (
              <p className="text-sm text-muted">Polling Unit Officer (fixed)</p>
            ) : (
              <div className="space-y-2">
                {eligibleRoleOptions.map((item) => (
                  <label key={item.value} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={roles.includes(item.value)}
                      onChange={(event) => {
                        setRoles((current) =>
                          event.target.checked
                            ? [...current, item.value]
                            : current.filter((role) => role !== item.value),
                        );
                      }}
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <SelectField
            label="Account status"
            value={accountStatus}
            onChange={(event) =>
              setAccountStatus(event.target.value as UserExportAccountFilter)
            }
            options={[
              { value: "all", label: "All Accounts" },
              { value: "active", label: "Active" },
              { value: "inactive", label: "Inactive" },
              { value: "suspended", label: "Suspended" },
            ]}
          />

          <div className="flex justify-between gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => router.push("/dashboard/users/exports")}>
              Back
            </Button>
            <Button type="button" disabled={busy} onClick={() => void loadPreview(1)}>
              Continue
            </Button>
          </div>
        </section>
      ) : null}

      {step === 2 && preview ? (
        <section className="space-y-4">
          <div className="border border-line p-5 text-sm">
            <h2 className="font-semibold text-ink">Export summary</h2>
            <dl className="mt-3 grid gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-muted">Scope</dt>
                <dd className="font-medium">{preview.geographyLabel}</dd>
              </div>
              <div>
                <dt className="text-muted">Account status</dt>
                <dd className="font-medium">{preview.accountStatus}</dd>
              </div>
              <div>
                <dt className="text-muted">Included roles</dt>
                <dd className="font-medium">
                  {preview.roles === "all" ? "All eligible roles" : preview.roles.join(", ")}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Total users</dt>
                <dd className="font-medium">{preview.totalUsers.toLocaleString()}</dd>
              </div>
            </dl>
          </div>

          <SearchInput
            label="Search users"
            value={search}
            onChange={(value) => setSearch(value)}
            placeholder="Search by name, email or login ID"
          />
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={() => void loadPreview(1, search)}>
              Apply search
            </Button>
          </div>

          {preview.totalUsers === 0 ? (
            <EmptyState
              title="No accounts match the selected scope"
              message="Adjust the location, roles or account status and try again."
            />
          ) : (
            <>
              <DataTable
                columns={[
                  { key: "login", header: "User ID", render: (row) => row.loginId ?? "—" },
                  { key: "name", header: "Full name", render: (row) => row.fullName },
                  { key: "email", header: "Email", render: (row) => row.email },
                  { key: "role", header: "Role", render: (row) => row.role },
                  { key: "state", header: "State", render: (row) => row.stateName ?? "—" },
                  { key: "lga", header: "LGA", render: (row) => row.lgaName ?? "—" },
                  { key: "ward", header: "Ward", render: (row) => row.wardName ?? "—" },
                  {
                    key: "pu",
                    header: "Polling unit",
                    render: (row) => row.pollingUnitName ?? "—",
                  },
                  { key: "status", header: "Status", render: (row) => row.accountStatus },
                ]}
                rows={preview.rows}
              />
              <Pagination
                page={page}
                pageSize={preview.pageSize}
                total={preview.totalUsers}
                onPageChange={(next) => void loadPreview(next, search)}
              />
            </>
          )}

          <div className="flex justify-between gap-3">
            <Button type="button" variant="secondary" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button
              type="button"
              disabled={preview.totalUsers === 0}
              onClick={() => setStep(3)}
            >
              Continue
            </Button>
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="max-w-2xl space-y-4 border border-line p-5">
          <Input
            label="File name"
            value={fileName}
            onChange={(event) => setFileName(event.target.value)}
          />

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink">File format</legend>
            <label className="mr-4 inline-flex items-center gap-2 text-sm">
              <input
                type="radio"
                checked={format === "xlsx"}
                onChange={() => {
                  setFormat("xlsx");
                  setFileName((name) => name.replace(/\.csv$/i, ".xlsx"));
                }}
              />
              Excel (.xlsx)
            </label>
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="radio"
                checked={format === "csv"}
                onChange={() => {
                  setFormat("csv");
                  setFileName((name) => name.replace(/\.xlsx$/i, ".csv"));
                }}
              />
              CSV (.csv)
            </label>
          </fieldset>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={issuePasswords}
              onChange={(event) => setIssuePasswords(event.target.checked)}
            />
            <span>
              <strong>User register + new temporary passwords</strong>
              <span className="mt-1 block text-muted">
                Existing passwords will be replaced. Temporary passwords appear only in the
                protected download and are never shown in export history.
              </span>
            </span>
          </label>

          {issuePasswords ? (
            <Input
              label="Confirm your password"
              type="password"
              showPasswordToggle
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="current-password"
            />
          ) : null}

          <div className="flex justify-between gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setStep(2)}>
              Back
            </Button>
            <Button
              type="button"
              disabled={busy || (issuePasswords && !confirmPassword)}
              onClick={() => void generate(false)}
            >
              Generate export
            </Button>
          </div>
        </section>
      ) : null}

      {step === 4 ? (
        <PageLoading label="Preparing user records. Please keep this page open." />
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm credential issuance"
        message={`You are about to issue new temporary passwords to ${preview?.totalUsers ?? 0} user accounts (${preview?.geographyLabel ?? "selected scope"}). Existing passwords will stop working. Users must change their password at first login.`}
        confirmLabel="Confirm and generate"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void generate(true)}
      />
    </div>
  );
}
