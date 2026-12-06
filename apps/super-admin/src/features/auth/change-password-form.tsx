"use client";

import { useState } from "react";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { PASSWORD_GUIDANCE, PASSWORD_MESSAGES, validateNewPassword } from "@/lib/branding";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineLoading } from "@/components/ui/loading";

export function ChangePasswordForm({
  firstLogin = false,
  onSuccess,
}: {
  firstLogin?: boolean;
  onSuccess?: () => void;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    if (!currentPassword || !newPassword) {
      setError("Enter your current password and a new password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(PASSWORD_MESSAGES.confirmMismatch);
      return;
    }
    const policyError = validateNewPassword(newPassword);
    if (policyError) {
      setError(policyError);
      return;
    }
    if (currentPassword === newPassword) {
      setError(PASSWORD_MESSAGES.mustDiffer);
      return;
    }
    setPending(true);
    try {
      await adminApi("auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      onSuccess?.();
      if (!onSuccess) {
        window.location.assign("/login?passwordUpdated=1");
      }
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="flex w-full flex-col gap-4" onSubmit={onSubmit} noValidate>
      {firstLogin ? (
        <p className="text-sm text-muted">
          You must set a new password before continuing. Temporary credentials cannot be reused after
          this change. {PASSWORD_GUIDANCE}
        </p>
      ) : null}
      <Input
        label="Current password"
        type="password"
        showPasswordToggle
        autoComplete="current-password"
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
        disabled={pending}
      />
      <Input
        label="New password"
        type="password"
        showPasswordToggle
        autoComplete="new-password"
        value={newPassword}
        onChange={(event) => setNewPassword(event.target.value)}
        disabled={pending}
        hint={PASSWORD_GUIDANCE}
      />
      <Input
        label="Confirm new password"
        type="password"
        showPasswordToggle
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        disabled={pending}
      />
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? <InlineLoading label="Saving..." /> : "Update password"}
      </Button>
    </form>
  );
}
