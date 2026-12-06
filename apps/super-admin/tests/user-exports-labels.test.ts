import { describe, expect, it } from "vitest";
import { defaultRoles, scopeLabel } from "../src/features/users/exports/export-labels";

describe("user export labels", () => {
  it("limits roles by geographical scope", () => {
    expect(defaultRoles("all")).toContain("STATE_ADMIN");
    expect(defaultRoles("lga")).not.toContain("STATE_ADMIN");
    expect(defaultRoles("ward")).toEqual(["WARD_SUPERVISOR", "POLLING_UNIT_OFFICER"]);
    expect(defaultRoles("polling_unit")).toEqual(["POLLING_UNIT_OFFICER"]);
  });

  it("labels scopes for history tables", () => {
    expect(scopeLabel("all")).toBe("All Users");
    expect(scopeLabel("polling_unit")).toBe("By Polling Unit");
  });
});
