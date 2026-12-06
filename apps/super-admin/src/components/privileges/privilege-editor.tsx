"use client";

import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import {
  defaultPrivileges,
  eligiblePrivileges,
  privilegeGroups,
  type AdminRole,
  type PrivilegeId,
} from "@/data/privileges";
import { users } from "@/data/fixtures";

export function PrivilegeEditor({
  role,
  value,
  mode,
  onModeChange,
  onChange,
}: {
  role: AdminRole | "";
  value: PrivilegeId[];
  mode: "default" | "custom" | "copy";
  onModeChange: (mode: "default" | "custom" | "copy") => void;
  onChange: (next: PrivilegeId[]) => void;
}) {
  const eligible = useMemo(() => (role ? eligiblePrivileges(role) : []), [role]);
  const copySources = users.filter((user) => user.role === role);

  if (!role) {
    return (
      <p className="text-sm text-muted">Select a role to configure eligible administrative privileges.</p>
    );
  }

  function toggle(id: PrivilegeId) {
    if (!eligible.includes(id)) return;
    onModeChange("custom");
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={mode === "default" ? "primary" : "secondary"}
          onClick={() => {
            onModeChange("default");
            onChange(defaultPrivileges(role));
          }}
        >
          Default permissions
        </Button>
        <Button
          type="button"
          variant={mode === "custom" ? "primary" : "secondary"}
          onClick={() => onModeChange("custom")}
        >
          Custom permissions
        </Button>
        <Button
          type="button"
          variant={mode === "copy" ? "primary" : "secondary"}
          onClick={() => onModeChange("copy")}
        >
          Copy from another user
        </Button>
      </div>

      {mode === "copy" ? (
        <SelectField
          label="Copy privileges from"
          value=""
          allowEmpty
          emptyLabel="Select a user with the same role"
          onChange={(event) => {
            const source = users.find((user) => user.id === event.target.value);
            if (!source) return;
            onChange(source.privileges.filter((id) => eligible.includes(id)));
          }}
          options={copySources.map((user) => ({
            value: user.id,
            label: `${user.userId} — ${user.fullName}`,
          }))}
        />
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={() => onChange([...eligible])}>
          Select all permitted
        </Button>
        <Button type="button" variant="secondary" onClick={() => onChange([])}>
          Clear selections
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            onModeChange("default");
            onChange(defaultPrivileges(role));
          }}
        >
          Restore defaults
        </Button>
      </div>

      <div className="space-y-4">
        {privilegeGroups.map((group) => {
          const permissions = group.permissions.filter((item) => eligible.includes(item.id));
          if (permissions.length === 0) return null;
          return (
            <fieldset key={group.id} className="border border-line p-3">
              <legend className="px-1 text-sm font-semibold text-ink">{group.label}</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {permissions.map((permission) => (
                  <label key={permission.id} className="flex min-h-10 items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 accent-pine"
                      checked={value.includes(permission.id)}
                      onChange={() => toggle(permission.id)}
                    />
                    <span>{permission.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>

      <p className="text-sm text-muted">
        Privileges never expand beyond the selected role. Jurisdiction still limits where these actions may apply.
        Publication, election configuration and system settings remain Super Admin only.
      </p>
    </div>
  );
}
