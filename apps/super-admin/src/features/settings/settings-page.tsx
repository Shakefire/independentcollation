"use client";

import { PageHeader } from "@/components/layout/page-header";
import { ChangePasswordForm } from "@/features/auth/change-password-form";

export function SettingsPage() {
  return (
    <div className="max-w-lg">
      <PageHeader
        title="Settings"
        description="Account security for your Super Admin session."
      />
      <div className="mb-6 space-y-2 text-sm text-muted">
        <p>
          Password reset for other users is handled through user administration workflows. This form
          only updates your own sign-in password.
        </p>
        <p>
          Notifications are delivered in the application only. There are no email or SMS preference
          controls on this screen.
        </p>
      </div>
      <ChangePasswordForm />
    </div>
  );
}