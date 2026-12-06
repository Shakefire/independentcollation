"use client";

import { useState } from "react";
import type { ApiErrorBody, AuthUser } from "@election/api-contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineLoading } from "@/components/ui/loading";

export function LoginForm({ initialError = "" }: { initialError?: string }) {
  const [error, setError] = useState(initialError);
  const [usernameError, setUsernameError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = new FormData(event.currentTarget);
    const username = String(form.get("username") ?? "").trim();
    const password = String(form.get("password") ?? "");

    const nextUsernameError = username ? "" : "Enter your User ID.";
    const nextPasswordError = password ? "" : "Enter your password.";
    setUsernameError(nextUsernameError);
    setPasswordError(nextPasswordError);
    setError("");
    if (nextUsernameError || nextPasswordError) return;

    setPending(true);
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: username,
          password,
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | ApiErrorBody
        | { data: { user: AuthUser } }
        | null;
      if (!response.ok) {
        const err = body && "error" in body ? body.error : null;
        setError(
          err?.code === "FORBIDDEN"
            ? "You do not have permission to access this application."
            : "Unable to sign in. Check your User ID and password and try again.",
        );
        return;
      }
      const user = body && "data" in body ? body.data.user : null;
      if (user?.mustChangePassword) {
        window.location.assign("/dashboard/change-password");
        return;
      }
      window.location.assign("/dashboard");
    } catch {
      setError("The server could not be reached. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="flex w-full flex-col gap-4" onSubmit={onSubmit} noValidate>
      <Input
        label="User ID"
        name="username"
        autoComplete="username"
        placeholder="Enter your User ID"
        error={usernameError}
        disabled={pending}
      />
      <Input
        label="Password"
        name="password"
        autoComplete="current-password"
        placeholder="Enter your password"
        showPasswordToggle
        error={passwordError}
        disabled={pending}
      />
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="mt-1 w-full uppercase tracking-wide">
        {pending ? <InlineLoading label="Signing in..." /> : "Sign in"}
      </Button>
    </form>
  );
}
