import { describe, expect, it } from "vitest";
import { AppError } from "../src/shared/errors";
import { assertPasswordPolicy } from "../src/shared/security/security-policy";
import { generateTemporaryPassword } from "../src/modules/users/credentials";

describe("password policy", () => {
  it("accepts flexible passwords of 4–8 characters", () => {
    expect(() => assertPasswordPolicy("pass")).not.toThrow();
    expect(() => assertPasswordPolicy("1234")).not.toThrow();
    expect(() => assertPasswordPolicy("password".slice(0, 8))).not.toThrow();
    expect(() => assertPasswordPolicy("ALLUPPER")).not.toThrow();
    expect(() => assertPasswordPolicy("Simple!!")).not.toThrow();
  });

  it("rejects passwords shorter than 4 characters", () => {
    expect(() => assertPasswordPolicy("abc")).toThrow(AppError);
    try {
      assertPasswordPolicy("12");
      throw new Error("expected failure");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).message).toContain("at least 4");
    }
  });

  it("rejects passwords longer than 8 characters", () => {
    expect(() => assertPasswordPolicy("123456789")).toThrow(AppError);
    try {
      assertPasswordPolicy("toolong12");
      throw new Error("expected failure");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).message).toContain("exceed 8");
    }
  });

  it("generates temporary passwords of exactly 8 characters", () => {
    for (let i = 0; i < 20; i += 1) {
      const temp = generateTemporaryPassword();
      expect(temp).toHaveLength(8);
      expect(() => assertPasswordPolicy(temp)).not.toThrow();
    }
  });
});
