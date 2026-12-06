import { PageHeader } from "@/components/layout/page-header";
import { ChangePasswordForm } from "@/features/auth/change-password-form";
import { getCurrentUser } from "@/lib/session";
import { isUiOnlyMode } from "@/lib/ui-demo";

export default async function ChangePasswordPage() {
  const user = isUiOnlyMode() ? null : await getCurrentUser();
  const firstLogin = Boolean(user?.mustChangePassword);

  return (
    <div className="max-w-lg">
      <PageHeader
        title={firstLogin ? "Set a new password" : "Change password"}
        description={
          firstLogin
            ? "Your account requires a password change before you can use the administration platform."
            : "Update your Super Admin password. Sessions remain bound to the current account."
        }
      />
      <ChangePasswordForm
        firstLogin={firstLogin}
        onSuccess={undefined}
      />
    </div>
  );
}
