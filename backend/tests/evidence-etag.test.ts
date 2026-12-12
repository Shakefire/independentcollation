import { describe, expect, it } from "vitest";
import { normalizeUploadedPartEtag } from "../src/modules/evidence/etag";

describe("normalizeUploadedPartEtag", () => {
  it("strips quotes and a weak validator before R2 completion", () => {
    expect(normalizeUploadedPartEtag('"abc123"')).toBe("abc123");
    expect(normalizeUploadedPartEtag('W/"abc123"')).toBe("abc123");
    expect(normalizeUploadedPartEtag("  abc123  ")).toBe("abc123");
  });
});
