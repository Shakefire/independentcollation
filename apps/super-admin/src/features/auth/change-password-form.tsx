"use client";

import { useState } from "react";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineLoading } from "@/components/ui/loading";

const PASSWORD_HINT =
  "New password must be at least 12 characters and include uppercase, lowercase, and a digit.";

function validateNewPassword(password: string): string | null {
  if (password.length < 12 || password.length > 200) {
    return "Password must be between 12 and 200 characters.";
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must include uppercase, lowercase, and a digit.";
  }
  return null;
}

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
      setError("New password and confirmation do not match.");
      return;
    }
    const policyError = validateNewPassword(newPassword);
    if (policyError) {
      setError(policyError);
      return;
    }
    if (currentPassword === newPassword) {
      setError("New password must be different from the current password.");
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
        // Sessions are revoked after a password change — force a fresh sign-in.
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
          You must set a new password before continuing. Temporary credentials cannot be reused after this
          change. {PASSWORD_HINT}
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
        hint={PASSWORD_HINT}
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
