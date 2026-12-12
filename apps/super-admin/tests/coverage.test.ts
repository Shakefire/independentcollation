import { describe, expect, it } from "vitest";
import { formatCoverageLabel } from "@/lib/coverage";

describe("formatCoverageLabel", () => {
  it("does not show 0% when at least one unit is submitted", () => {
    expect(formatCoverageLabel(0, 1)).toBe("<0.1%");
    expect(formatCoverageLabel(0, 0)).toBe("0%");
    expect(formatCoverageLabel(6.3, 1)).toBe("6.3%");
  });
});
