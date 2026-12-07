import { redirect } from "next/navigation";
import { SystemMark } from "@/components/brand/system-mark";
import { LoginForm } from "@/features/auth/login-form";
import { PRODUCT_NAME, PASSWORD_MESSAGES } from "@/lib/branding";
import { dashboardAccess } from "@/lib/access";
import { getCurrentUser } from "@/lib/session";
import { isUiOnlyMode } from "@/lib/ui-demo";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; passwordUpdated?: string }>;
}) {
  if (!isUiOnlyMode()) {
    try {
      const user = await getCurrentUser();
      if (dashboardAccess(user) === "allow") {
        if (user?.mustChangePassword) redirect("/dashboard/change-password");
        redirect("/dashboard");
      }
    } catch {
      // Session probe must never block the login form (stale cookies / API blips).
    }
  }

  const params = await searchParams;
  const initialError =
    params.error === "forbidden"
      ? "You do not have permission to access this application."
      : params.error === "session"
        ? "Your session has expired. Sign in again to continue."
        : "";
  const passwordUpdatedNotice =
    params.passwordUpdated === "1" ? PASSWORD_MESSAGES.updated : "";

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-10">
      <div className="w-full max-w-md border border-line bg-white px-6 py-8 sm:px-8">
        <div className="flex flex-col items-center text-center">
          <SystemMark className="h-11 w-11" />
          <p className="mt-4 text-sm font-semibold tracking-[0.08em] text-pine uppercase">
            {PRODUCT_NAME}
          </p>
          <h1 className="mt-5 text-xl font-semibold text-ink">Welcome to {PRODUCT_NAME}</h1>
          <p className="mt-2 text-sm text-muted">
            Sign in with your assigned User ID and password.
          </p>
        </div>
        {passwordUpdatedNotice ? (
          <p
            className="mt-6 rounded border border-pine/30 bg-pine-soft px-3 py-2 text-sm text-pine"
            role="status"
          >
            {passwordUpdatedNotice}
          </p>
        ) : null}
        <div className="mt-8">
          <LoginForm initialError={initialError} />
        </div>
        <p className="mt-4 text-center text-sm text-muted">
          This application is for authorised users. Accounts are created by administrators.
        </p>
        <p className="mt-2 text-center text-sm text-muted">
          If you cannot sign in, contact an authorised administrator to reset your password.
        </p>
      </div>
    </main>
  );
}
