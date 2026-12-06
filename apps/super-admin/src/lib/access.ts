import type { AuthUser, Role } from "@election/api-contracts";

export type AccessDecision = "allow" | "login" | "forbidden";

export function dashboardAccess(user: AuthUser | null): AccessDecision {
  if (!user) return "login";
  if (!user.roles.includes("SUPER_ADMIN")) return "forbidden";
  return "allow";
}

export function adminLoginAllowed(roles: Role[]): boolean {
  return roles.includes("SUPER_ADMIN");
}

export function requestHasAccessCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => {
    const [name, value] = part.trim().split("=");
    return name === "erms_access" && Boolean(value);
  });
}
