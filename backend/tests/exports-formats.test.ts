import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { app } from "../src/index";
import { createUser } from "../src/modules/auth/service";

const password = "Correct-horse-battery1";

async function loginAsSuperAdmin() {
  const email = `sa-export-${crypto.randomUUID()}@example.com`;
  await createUser(env.DB, {
    fullName: "Super Admin Export",
    email,
    password,
    roles: ["SUPER_ADMIN"],
  });
  const response = await app.request(
    "/api/v1/auth/login",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    },
    env,
  );
  expect(response.status).toBe(200);
  const body = await response.json<{ data: { accessToken: string } }>();
  return body.data.accessToken;
}

describe("export formats", () => {
  it("returns real CSV, OOXML XLSX and PDF for parties export", async () => {
    const token = await loginAsSuperAdmin();

    const csv = await app.request(
      "/api/v1/exports/parties?format=csv",
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const csvText = await csv.text();
    expect(csvText).toContain("id,name,acronym");

    const xlsx = await app.request(
      "/api/v1/exports/parties?format=xlsx",
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get("content-type")).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(xlsx.headers.get("content-disposition")).toContain(".xlsx");
    const xlsxBytes = new Uint8Array(await xlsx.arrayBuffer());
    expect(xlsxBytes[0]).toBe(0x50);
    expect(xlsxBytes[1]).toBe(0x4b);
    expect(xlsxBytes[2]).toBe(0x03);
    expect(xlsxBytes[3]).toBe(0x04);

    const pdf = await app.request(
      "/api/v1/exports/parties?format=pdf",
      { headers: { authorization: `Bearer ${token}` } },
      env,
    );
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toContain("application/pdf");
    const pdfText = new TextDecoder().decode(await pdf.arrayBuffer());
    expect(pdfText.startsWith("%PDF-")).toBe(true);
    expect(pdfText).toContain("%%EOF");
  });
});
