"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  AccountStatus,
  ManagedRole,
  ManagedUserList,
  ManagedUserListItemDto,
  ResetManagedUserPasswordResponse,
} from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageLoading } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { TemporaryPasswordDialog } from "@/components/ui/temporary-password-dialog";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useGeoCascade } from "@/lib/use-geo-cascade";
import { accountStatusLabels, jurisdictionLabel, labelForRole, managedRoleOptions } from "@/lib/role-labels";

const pageSize = 25;

export function UsersPage() {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 350);
  const [role, setRole] = useState("");
  const [stateId, setStateId] = useState("");
  const [lgaId, setLgaId] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ManagedUserList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ManagedUserListItemDto | null>(null);
  const [pendingReset, setPendingReset] = useState<ManagedUserListItemDto | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [tempPassword, setTempPassword] = useState<{ userLabel: string; password: string } | null>(
    null,
  );

  const geo = useGeoCascade({ stateId, lgaId, wardId: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    if (debouncedQuery.trim()) params.set("search", debouncedQuery.trim());
    if (role) params.set("role", role);
    if (status) params.set("status", status);
    if (stateId) params.set("stateId", stateId);
    if (lgaId) params.set("lgaId", lgaId);
    try {
      const result = await adminApi<ManagedUserList>(`users?${params.toString()}`);
      setData(result);
    } catch (err) {
      setError(adminErrorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, lgaId, page, role, stateId, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleActive(row: ManagedUserListItemDto) {
    const path =
      row.accountStatus === "active" ? `users/${row.id}/deactivate` : `users/${row.id}/activate`;
    try {
      await adminApi(path, { method: "POST" });
      showSuccess(`Account status updated for ${row.loginId ?? row.email}.`);
      await load();
    } catch (err) {
      setError(adminErrorMessage(err));
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setActionPending(true);
    try {
      await adminApi(`users/${pendingDelete.id}/delete`, { method: "POST" });
      showSuccess("User account deleted.");
      setPendingDelete(null);
      await load();
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setActionPending(false);
    }
  }

  async function confirmReset() {
    if (!pendingReset) return;
    setActionPending(true);
    try {
      const result = await adminApi<ResetManagedUserPasswordResponse>(
        `users/${pendingReset.id}/reset-password`,
        { method: "POST" },
      );
      setTempPassword({
        userLabel: `${result.user.fullName} (${result.user.loginId ?? result.user.email})`,
        password: result.temporaryPassword,
      });
      setPendingReset(null);
      showSuccess("Temporary password generated.");
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setActionPending(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Users"
        description="Create and manage system accounts. Actions are enforced by the backend."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => router.push("/dashboard/users/exports")}>
              Exports
            </Button>
            <Button type="button" onClick={() => router.push("/dashboard/users/create")}>
              Create Account
            </Button>
          </div>
        }
      />

      <FilterBar>
        <SearchInput
          label="Search"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Search by User ID, name or email"
        />
        <SelectField
          label="Role"
          value={role}
          allowEmpty
          emptyLabel="All roles"
          onChange={(event) => {
            setRole(event.target.value);
            setPage(1);
          }}
          options={managedRoleOptions}
        />
        <SelectField
          label="State"
          value={stateId}
          allowEmpty
          emptyLabel="All states"
          onChange={(event) => {
            setStateId(event.target.value);
            setLgaId("");
            setPage(1);
          }}
          options={geo.states.map((state) => ({ value: state.id, label: state.name }))}
        />
        <SelectField
          label="LGA"
          value={lgaId}
          allowEmpty
          emptyLabel="All LGAs"
          onChange={(event) => {
            setLgaId(event.target.value);
            setPage(1);
          }}
          options={geo.lgas.map((lga) => ({ value: lga.id, label: lga.name }))}
        />
        <SelectField
          label="Status"
          value={status}
          allowEmpty
          emptyLabel="All statuses"
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          options={(Object.keys(accountStatusLabels) as AccountStatus[]).map((value) => ({
            value,
            label: accountStatusLabels[value],
          }))}
        />
      </FilterBar>

      {loading ? <PageLoading label="Loading accounts..." /> : null}
      {!loading && error ? (
        <ErrorState title="Unable to load users" message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && !error && data && data.items.length === 0 ? (
        <EmptyState
          title="No matching accounts"
          message="Try a different search or clear the current filters."
        />
      ) : null}
      {!loading && !error && data && data.items.length > 0 ? (
        <>
          <DataTable
            rows={data.items}
            onRowClick={(row) => router.push(`/dashboard/users/${row.id}`)}
            columns={[
              {
                key: "userId",
                header: "User ID",
                render: (row) => (
                  <Link
                    href={`/dashboard/users/${row.id}`}
                    className="font-semibold text-pine hover:underline"
                  >
                    {row.loginId ?? "—"}
                  </Link>
                ),
              },
              { key: "name", header: "Full name", render: (row) => row.fullName },
              {
                key: "role",
                header: "Role",
                render: (row) => labelForRole(row.role as ManagedRole),
              },
              {
                key: "jurisdiction",
                header: "Jurisdiction",
                render: (row) => jurisdictionLabel(row),
              },
              { key: "email", header: "Email", render: (row) => row.email },
              {
                key: "status",
                header: "Status",
                render: (row) => <StatusBadge status={row.accountStatus} />,
              },
              {
                key: "actions",
                header: "Actions",
                render: (row) => (
                  <ActionMenu
                    items={[
                      {
                        id: "view",
                        label: "View account",
                        onSelect: () => router.push(`/dashboard/users/${row.id}`),
                      },
                      {
                        id: "reset",
                        label: "Reset password",
                        onSelect: () => setPendingReset(row),
                      },
                      {
                        id: "toggle",
                        label: row.accountStatus === "active" ? "Deactivate" : "Activate",
                        onSelect: () => void toggleActive(row),
                      },
                      {
                        id: "delete",
                        label: "Delete account",
                        destructive: true,
                        onSelect: () => setPendingDelete(row),
                      },
                    ]}
                  />
                ),
              },
            ]}
          />
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPageChange={setPage}
          />
        </>
      ) : null}

      {pendingDelete ? (
        <ConfirmDialog
          open
          title="Delete account"
          message={`Delete ${pendingDelete.loginId ?? pendingDelete.email} (${pendingDelete.fullName})? The account can be undeleted later from the account page.`}
          confirmLabel={actionPending ? "Deleting..." : "Delete"}
          destructive
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}
      {pendingReset ? (
        <ConfirmDialog
          open
          title="Reset password"
          message={`Reset the password for ${pendingReset.loginId ?? pendingReset.email}? A new temporary password will be shown once.`}
          confirmLabel={actionPending ? "Resetting..." : "Reset password"}
          onCancel={() => setPendingReset(null)}
          onConfirm={() => void confirmReset()}
        />
      ) : null}
      {tempPassword ? (
        <TemporaryPasswordDialog
          open
          userLabel={tempPassword.userLabel}
          password={tempPassword.password}
          onClose={() => setTempPassword(null)}
        />
      ) : null}
    </div>
  );
}
