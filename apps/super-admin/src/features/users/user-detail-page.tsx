"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  ManagedUserDto,
  ResetManagedUserPasswordResponse,
  UpdateManagedUserRequest,
} from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DefinitionList, DetailSection } from "@/components/ui/detail-section";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { PageLoading } from "@/components/ui/loading";
import { StatusBadge } from "@/components/ui/status-badge";
import { TemporaryPasswordDialog } from "@/components/ui/temporary-password-dialog";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/format";
import { jurisdictionLabel, labelForRole } from "@/lib/role-labels";

export function UserDetailPage({ userId }: { userId: string }) {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [user, setUser] = useState<ManagedUserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"delete" | "suspend" | "reset" | "undelete" | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [actionPending, setActionPending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await adminApi<ManagedUserDto>(`users/${userId}`);
      setUser(result);
      setFullName(result.fullName);
      setEmail(result.email);
      setPhone(result.phone ?? "");
    } catch (err) {
      setError(adminErrorMessage(err));
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveProfile() {
    if (!user || actionPending) return;
    setActionPending(true);
    try {
      const body: UpdateManagedUserRequest = {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
      };
      const updated = await adminApi<ManagedUserDto>(`users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setUser(updated);
      setEditing(false);
      showSuccess("Account details updated.");
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setActionPending(false);
    }
  }

  async function runAction(path: string, successMessage: string) {
    if (!user || actionPending) return;
    setActionPending(true);
    try {
      const updated = await adminApi<ManagedUserDto | ResetManagedUserPasswordResponse>(path, {
        method: "POST",
      });
      if ("temporaryPassword" in updated) {
        setTempPassword(updated.temporaryPassword);
        setUser(updated.user);
      } else {
        setUser(updated);
      }
      showSuccess(successMessage);
      setConfirm(null);
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setActionPending(false);
    }
  }

  if (loading) return <PageLoading label="Loading account..." />;
  if (error && !user) {
    return (
      <ErrorState
        title="Account not found"
        message={error}
        onRetry={() => router.push("/dashboard/users")}
      />
    );
  }
  if (!user) return null;

  return (
    <div>
      <PageHeader
        title={user.fullName}
        description={user.loginId ?? user.email}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={() => setConfirm("reset")}>
              Reset password
            </Button>
            {user.accountStatus === "active" ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void runAction(`users/${user.id}/deactivate`, "Account deactivated.")}
              >
                Deactivate
              </Button>
            ) : user.accountStatus === "inactive" ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void runAction(`users/${user.id}/activate`, "Account activated.")}
              >
                Activate
              </Button>
            ) : null}
            {user.accountStatus === "suspended" ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void runAction(`users/${user.id}/restore`, "Account restored.")}
              >
                Restore
              </Button>
            ) : user.accountStatus !== "deleted" ? (
              <Button type="button" variant="secondary" onClick={() => setConfirm("suspend")}>
                Suspend
              </Button>
            ) : null}
            {user.accountStatus === "deleted" ? (
              <Button type="button" variant="secondary" onClick={() => setConfirm("undelete")}>
                Undelete
              </Button>
            ) : (
              <Button type="button" variant="danger" onClick={() => setConfirm("delete")}>
                Delete
              </Button>
            )}
          </>
        }
      />

      {error ? (
        <p className="mb-4 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <DetailSection title="Profile">
        {editing ? (
          <div className="grid max-w-xl gap-4 sm:grid-cols-2">
            <Input label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            <Input label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <div className="flex items-end gap-2 sm:col-span-2">
              <Button type="button" onClick={() => void saveProfile()} disabled={actionPending}>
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
                { label: "User ID", value: user.loginId ?? "—" },
                { label: "Full name", value: user.fullName },
                { label: "Email", value: user.email },
                { label: "Phone", value: user.phone ?? "—" },
                { label: "Role", value: labelForRole(user.role) },
                { label: "Status", value: <StatusBadge status={user.accountStatus} /> },
                { label: "Jurisdiction", value: jurisdictionLabel(user) },
                { label: "Must change password", value: user.mustChangePassword ? "Yes" : "No" },
                { label: "Last login", value: formatDateTime(user.lastLoginAt) },
                { label: "Created", value: formatDateTime(user.createdAt) },
                { label: "Updated", value: formatDateTime(user.updatedAt) },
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

      <ConfirmDialog
        open={confirm === "delete"}
        title="Delete account"
        message={`Delete ${user.loginId ?? user.email}? The account can be undeleted later.`}
        confirmLabel={actionPending ? "Deleting..." : "Delete"}
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runAction(`users/${user.id}/delete`, "Account deleted.")}
      />
      <ConfirmDialog
        open={confirm === "undelete"}
        title="Undelete account"
        message={`Restore deleted account ${user.loginId ?? user.email}?`}
        confirmLabel={actionPending ? "Restoring..." : "Undelete"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runAction(`users/${user.id}/undelete`, "Account undeleted.")}
      />
      <ConfirmDialog
        open={confirm === "suspend"}
        title="Suspend account"
        message={`Suspend ${user.loginId ?? user.email}?`}
        confirmLabel={actionPending ? "Suspending..." : "Suspend"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runAction(`users/${user.id}/suspend`, "Account suspended.")}
      />
      <ConfirmDialog
        open={confirm === "reset"}
        title="Reset password"
        message={`Reset the password for ${user.loginId ?? user.email}? A temporary password will be shown once.`}
        confirmLabel={actionPending ? "Resetting..." : "Reset password"}
        onCancel={() => setConfirm(null)}
        onConfirm={() =>
          void runAction(`users/${user.id}/reset-password`, "Temporary password generated.")
        }
      />
      <TemporaryPasswordDialog
        open={Boolean(tempPassword)}
        userLabel={`${user.fullName} (${user.loginId ?? user.email})`}
        password={tempPassword ?? ""}
        onClose={() => setTempPassword(null)}
      />
    </div>
  );
}
