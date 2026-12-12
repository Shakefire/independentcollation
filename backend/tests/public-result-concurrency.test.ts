import { describe, expect, it } from "vitest";
import { buildNationalChildren } from "../src/modules/public/directory-rollup";
import { clearCoalesceState, coalesce } from "../src/shared/coalesce";

describe("public result concurrency", () => {
  it("runs the loader once for a burst on the same key", async () => {
    clearCoalesceState();
    let active = 0;
    let maxActive = 0;
    let calls = 0;
    const load = async () => {
      calls += 1;
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 40));
      active -= 1;
      return { total: 176846, nrm: 8 };
    };

    const results = await Promise.all(
      Array.from({ length: 50 }, () => coalesce("burst-test", load)),
    );

    expect(calls).toBe(1);
    expect(maxActive).toBe(1);
    expect(results).toHaveLength(50);
    expect(results.every((row) => row.total === 176846 && row.nrm === 8)).toBe(true);
  });

  it("builds national children from a directory rollup without treating missing regions as extra votes", () => {
    const children = buildNationalChildren(
      {
        total: 10,
        rows: [
          { regionId: "north-east", expectedPollingUnits: 4 },
          { regionId: "south-west", expectedPollingUnits: 6 },
          { regionId: "not-a-region", expectedPollingUnits: 9 },
        ],
      },
      new Map([["north-east", 1]]),
    );

    expect(children.map((row) => [row.id, row.expectedPollingUnits, row.publishedPollingUnits])).toEqual([
      ["north-east", 4, 1],
      ["south-west", 6, 0],
    ]);
    expect(children.reduce((sum, row) => sum + row.publishedPollingUnits, 0)).toBe(1);
  });
});
