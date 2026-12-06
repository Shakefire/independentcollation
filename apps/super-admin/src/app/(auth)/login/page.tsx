import { redirect } from "next/navigation";
import { SystemMark } from "@/components/brand/system-mark";
import { LoginForm } from "@/features/auth/login-form";
import { dashboardAccess } from "@/lib/access";
import { getCurrentUser } from "@/lib/session";
import { isUiOnlyMode } from "@/lib/ui-demo";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; passwordUpdated?: string }>;
}) {
  if (!isUiOnlyMode()) {
    const user = await getCurrentUser();
    if (dashboardAccess(user) === "allow") {
      if (user?.mustChangePassword) redirect("/dashboard/change-password");
      redirect("/dashboard");
    }
  }

  const params = await searchParams;
  const initialError =
    params.error === "forbidden"
      ? "This application is limited to super administrators."
      : params.error === "session"
        ? "Session expired. Sign in again to continue."
        : "";
  const passwordUpdatedNotice =
    params.passwordUpdated === "1"
      ? "Password updated. Sign in again with your new password."
      : "";

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-10">
      <div className="w-full max-w-md border border-line bg-white px-6 py-8 sm:px-8">
        <div className="flex flex-col items-center text-center">
          <SystemMark className="h-11 w-11" />
          <p className="mt-4 text-sm font-semibold tracking-[0.12em] text-pine">
            ELECTION MANAGEMENT SYSTEM
          </p>
          <h1 className="mt-5 text-xl font-semibold text-ink">Sign in to your account</h1>
          <p className="mt-2 text-sm text-muted">
            Super Admin access only. Accounts are created by administrators.
          </p>
        </div>
        {passwordUpdatedNotice ? (
          <p className="mt-6 rounded border border-pine/30 bg-pine-soft px-3 py-2 text-sm text-pine" role="status">
            {passwordUpdatedNotice}
          </p>
        ) : null}
        <div className="mt-8">
          <LoginForm initialError={initialError} />
        </div>
        <p className="mt-6 text-center text-sm text-muted">
          Password resets are performed by an authorized administrator. Contact your
          administrator if you cannot sign in.
        </p>
      </div>
    </main>
  );
}
