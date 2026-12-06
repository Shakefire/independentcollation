"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CreateManagedUserResponse, ManagedRole } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { managedRoleOptions } from "@/lib/role-labels";
import { useGeoCascade } from "@/lib/use-geo-cascade";

export function CreateUserPage() {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ManagedRole | "">("");
  const [stateId, setStateId] = useState("");
  const [lgaId, setLgaId] = useState("");
  const [wardId, setWardId] = useState("");
  const [pollingUnitId, setPollingUnitId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<{
    loginId: string;
    password: string;
    expiresAt: string;
  } | null>(null);

  const geo = useGeoCascade({ stateId, lgaId, wardId });

  function validate() {
    const next: Record<string, string> = {};
    if (!fullName.trim()) next.fullName = "Enter the full name.";
    if (!email.trim()) next.email = "Enter an email address.";
    if (!role) next.role = "Select a role.";
    if (!stateId) next.stateId = "Select a state.";
    if (
      (role === "LGA_ADMIN" || role === "WARD_SUPERVISOR" || role === "POLLING_UNIT_OFFICER") &&
      !lgaId
    ) {
      next.lgaId = "Select an LGA.";
    }
    if ((role === "WARD_SUPERVISOR" || role === "POLLING_UNIT_OFFICER") && !wardId) {
      next.wardId = "Select a ward.";
    }
    if (role === "POLLING_UNIT_OFFICER" && !pollingUnitId) {
      next.pollingUnitId = "Select a polling unit.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onCreate() {
    if (!validate() || !role || pending) return;
    setPending(true);
    setFormError(null);
    try {
      const result = await adminApi<CreateManagedUserResponse>("users", {
        method: "POST",
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          role,
          stateId,
          lgaId: lgaId || null,
          wardId: wardId || null,
          pollingUnitId: pollingUnitId || null,
        }),
      });
      setCreated({
        loginId: result.user.loginId ?? result.user.email,
        password: result.temporaryPassword,
        expiresAt: result.temporaryPasswordExpiresAt,
      });
      showSuccess("User account created successfully.");
    } catch (err) {
      setFormError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (created) {
    return (
      <div>
        <PageHeader
          title="Account created successfully"
          description="Provide these credentials to the user securely. They are shown only once."
        />
        <div className="max-w-xl border border-line p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Generated User ID</p>
          <p className="mt-1 text-xl font-semibold text-ink">{created.loginId}</p>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">
            Temporary password
          </p>
          <p className="mt-1 font-mono text-lg text-ink">{created.password}</p>
          <p className="mt-4 text-sm text-muted">
            Temporary password expires at {new Date(created.expiresAt).toLocaleString()}. The user must
            change this password on first login.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(created.loginId);
                showSuccess("User ID copied.");
              }}
            >
              Copy User ID
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(created.password);
                showSuccess("Temporary password copied.");
              }}
            >
              Copy temporary password
            </Button>
            <Button type="button" onClick={() => router.push("/dashboard/users")}>
              Back to users
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Create User Account"
        description="Enter the user's information and assign their system responsibility."
      />
      <div className="max-w-3xl space-y-6">
        <section className="border border-line p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Personal information
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Input
              label="Full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              error={errors.fullName}
              placeholder="Enter full name"
            />
            <Input
              label="Phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Enter phone number"
            />
            <Input
              label="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              placeholder="Enter email address"
            />
          </div>
        </section>

        <section className="border border-line p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Account assignment
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Role"
              value={role}
              error={errors.role}
              allowEmpty
              emptyLabel="Select account category"
              onChange={(event) => {
                setRole(event.target.value as ManagedRole | "");
                setLgaId("");
                setWardId("");
                setPollingUnitId("");
              }}
              options={managedRoleOptions}
            />
            <SelectField
              label="State"
              value={stateId}
              error={errors.stateId}
              allowEmpty
              emptyLabel="Select state"
              onChange={(event) => {
                setStateId(event.target.value);
                setLgaId("");
                setWardId("");
                setPollingUnitId("");
              }}
              options={geo.states.map((state) => ({ value: state.id, label: state.name }))}
            />
            {role === "LGA_ADMIN" ||
            role === "WARD_SUPERVISOR" ||
            role === "POLLING_UNIT_OFFICER" ? (
              <SelectField
                label="Local Government Area"
                value={lgaId}
                error={errors.lgaId}
                allowEmpty
                emptyLabel="Select LGA"
                onChange={(event) => {
                  setLgaId(event.target.value);
                  setWardId("");
                  setPollingUnitId("");
                }}
                options={geo.lgas.map((lga) => ({ value: lga.id, label: lga.name }))}
              />
            ) : null}
            {role === "WARD_SUPERVISOR" || role === "POLLING_UNIT_OFFICER" ? (
              <SelectField
                label="Ward"
                value={wardId}
                error={errors.wardId}
                allowEmpty
                emptyLabel="Select ward"
                onChange={(event) => {
                  setWardId(event.target.value);
                  setPollingUnitId("");
                }}
                options={geo.wards.map((ward) => ({ value: ward.id, label: ward.name }))}
              />
            ) : null}
            {role === "POLLING_UNIT_OFFICER" ? (
              <SelectField
                label="Polling Unit"
                value={pollingUnitId}
                error={errors.pollingUnitId}
                allowEmpty
                emptyLabel="Select Polling Unit"
                onChange={(event) => setPollingUnitId(event.target.value)}
                options={geo.pollingUnits.map((unit) => ({
                  value: unit.id,
                  label: unit.code ? `${unit.name} (${unit.code})` : unit.name,
                }))}
              />
            ) : null}
          </div>
          <p className="mt-4 text-sm text-muted">
            The backend generates a unique User ID and temporary password. Privileges follow the role
            and jurisdiction rules enforced by the API.
          </p>
        </section>

        {formError ? (
          <p className="text-sm text-danger" role="alert">
            {formError}
          </p>
        ) : null}

        <div className="flex gap-2">
          <Button type="button" onClick={() => void onCreate()} disabled={pending}>
            {pending ? "Creating..." : "Generate Account"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.push("/dashboard/users")}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
