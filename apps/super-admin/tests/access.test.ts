import { describe, expect, it } from "vitest";
import { adminLoginAllowed, dashboardAccess, requestHasAccessCookie } from "@/lib/access";
import type { AuthUser } from "@election/api-contracts";

const admin: AuthUser = {
  id: "1",
  fullName: "Ada",
  email: "ada@example.com",
  accountStatus: "active",
  roles: ["SUPER_ADMIN"],
};

describe("protected access", () => {
  it("sends anonymous visitors to sign in", () => {
    expect(dashboardAccess(null)).toBe("login");
    expect(requestHasAccessCookie(null)).toBe(false);
    expect(requestHasAccessCookie("theme=light")).toBe(false);
  });

  it("rejects an authenticated user who is not a super administrator", () => {
    expect(dashboardAccess({ ...admin, roles: ["POLLING_UNIT_OFFICER"] })).toBe("forbidden");
    expect(adminLoginAllowed(["STATE_ADMIN"])).toBe(false);
  });

  it("allows a super administrator with a session cookie", () => {
    expect(dashboardAccess(admin)).toBe("allow");
    expect(adminLoginAllowed(admin.roles)).toBe(true);
    expect(requestHasAccessCookie("erms_access=token; erms_refresh=other")).toBe(true);
    expect(requestHasAccessCookie("erms_access=")).toBe(false);
  });
});
