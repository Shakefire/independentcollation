import { describe, expect, it } from "vitest";
import type { AuthUser } from "@election/api-contracts";
import { AppError } from "../src/shared/errors";
import { clampGeoFilterToActor } from "../src/shared/jurisdiction-scope";

function actor(partial: Partial<AuthUser> & { roles: AuthUser["roles"] }): AuthUser {
  return {
    id: partial.id ?? "u1",
    fullName: partial.fullName ?? "User",
    email: partial.email ?? "u@example.com",
    accountStatus: partial.accountStatus ?? "active",
    roles: partial.roles,
    loginId: partial.loginId ?? null,
    mustChangePassword: false,
    assignedStateId: partial.assignedStateId ?? null,
    assignedStateName: partial.assignedStateName ?? null,
    assignedLgaId: partial.assignedLgaId ?? null,
    assignedLgaName: partial.assignedLgaName ?? null,
    assignedWardId: partial.assignedWardId ?? null,
    assignedWardName: partial.assignedWardName ?? null,
    assignedPollingUnitId: partial.assignedPollingUnitId ?? null,
    assignedPollingUnitName: partial.assignedPollingUnitName ?? null,
  };
}

describe("clampGeoFilterToActor", () => {
  it("allows SUPER_ADMIN any geography", () => {
    const scoped = clampGeoFilterToActor(actor({ roles: ["SUPER_ADMIN"] }), {
      stateId: "st-other",
      lgaId: "lga-x",
      level: "lga",
    });
    expect(scoped.stateId).toBe("st-other");
    expect(scoped.lgaId).toBe("lga-x");
  });

  it("forces STATE_ADMIN onto assigned state and rejects foreign state", () => {
    const stateAdmin = actor({
      roles: ["STATE_ADMIN"],
      assignedStateId: "st-05",
    });
    const scoped = clampGeoFilterToActor(stateAdmin, { level: "national" });
    expect(scoped.stateId).toBe("st-05");
    expect(scoped.level).toBe("state");
    expect(() =>
      clampGeoFilterToActor(stateAdmin, { stateId: "st-24" }),
    ).toThrow(AppError);
  });

  it("forces LGA_ADMIN onto assigned LGA", () => {
    const lgaAdmin = actor({
      roles: ["LGA_ADMIN"],
      assignedStateId: "st-05",
      assignedLgaId: "lga-05-12",
    });
    const scoped = clampGeoFilterToActor(lgaAdmin, { stateId: "st-05" });
    expect(scoped.lgaId).toBe("lga-05-12");
    expect(scoped.level).toBe("lga");
    expect(() =>
      clampGeoFilterToActor(lgaAdmin, { lgaId: "lga-other" }),
    ).toThrow(AppError);
  });

  it("forces WARD_SUPERVISOR onto assigned ward", () => {
    const ward = actor({
      roles: ["WARD_SUPERVISOR"],
      assignedStateId: "st-05",
      assignedLgaId: "lga-05-12",
      assignedWardId: "ward-05-12-04",
    });
    const scoped = clampGeoFilterToActor(ward, {});
    expect(scoped.wardId).toBe("ward-05-12-04");
    expect(scoped.level).toBe("ward");
    expect(() =>
      clampGeoFilterToActor(ward, { wardId: "ward-other" }),
    ).toThrow(AppError);
  });

  it("fails closed when assignment is missing", () => {
    expect(() =>
      clampGeoFilterToActor(actor({ roles: ["STATE_ADMIN"] }), {}),
    ).toThrow(AppError);
  });
});
