import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { dashboardAccess } from "@/lib/access";
import { getCurrentUser } from "@/lib/session";
import { isUiOnlyMode } from "@/lib/ui-demo";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const uiOnly = isUiOnlyMode();
  const user = uiOnly
    ? {
        id: "ui-demo-admin",
        fullName: "Super Admin",
        email: "admin@example.com",
        accountStatus: "active" as const,
        roles: ["SUPER_ADMIN" as const],
        mustChangePassword: false,
      }
    : await getCurrentUser();

  if (!uiOnly) {
    const decision = dashboardAccess(user);
    if (decision === "login") redirect("/login?error=session");
    if (decision === "forbidden") redirect("/login?error=forbidden");
  }

  const pathname = (await headers()).get("x-pathname") ?? "";
  if (!uiOnly && user?.mustChangePassword && !pathname.startsWith("/dashboard/change-password")) {
    redirect("/dashboard/change-password");
  }

  return (
    <div className="min-h-screen bg-white">
      <AppHeader fullName={user?.fullName ?? "Super Admin"} />
      <div className="mx-auto flex w-full max-w-[90rem] flex-col md:min-h-[calc(100vh-3.75rem)] md:flex-row">
        <AppSidebar />
        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
