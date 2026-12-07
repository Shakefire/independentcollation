import { describe, expect, it } from "vitest";
import {
  LATEST_APK_KEY,
  LATEST_META_KEY,
  type AndroidApkManifest,
} from "../src/modules/app-releases/keys";

describe("app release keys", () => {
  it("uses the Independent Collation latest APK object path", () => {
    expect(LATEST_APK_KEY).toBe(
      "independent-collation/releases/android/latest/Independent-Collation.apk",
    );
    expect(LATEST_META_KEY).toBe(
      "independent-collation/releases/android/latest/manifest.json",
    );
  });

  it("defines a production manifest contract", () => {
    const sample: AndroidApkManifest = {
      productName: "Independent Collation",
      packageId: "com.electionresults.field",
      versionName: "1.0.0",
      versionCode: 1,
      fileName: "Independent-Collation.apk",
      contentType: "application/vnd.android.package-archive",
      byteSize: 1,
      sha256: "ABC",
      uploadedAt: new Date().toISOString(),
      apiBaseUrl: "https://erms-api-production.hassankabeer8935.workers.dev",
      channel: "production",
    };
    expect(sample.packageId).toBe("com.electionresults.field");
    expect(sample.channel).toBe("production");
  });
});
