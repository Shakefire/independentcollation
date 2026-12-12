import { describe, expect, it } from "vitest";
import { sniffImageContent } from "../src/modules/parties/logo-policy";
import { generateMonogramPng } from "../src/modules/parties/monogram-png";

describe("generateMonogramPng", () => {
  it("produces a PNG the logo policy accepts", () => {
    const png = generateMonogramPng("APC");
    expect(sniffImageContent(png)).toEqual({ contentType: "image/png", extension: "png" });
    expect(png.byteLength).toBeGreaterThan(100);
  });

  it("still produces a PNG when the acronym is empty", () => {
    const png = generateMonogramPng("");
    expect(sniffImageContent(png).contentType).toBe("image/png");
  });
});
