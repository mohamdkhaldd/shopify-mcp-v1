import { describe, expect, it } from "vitest";
import { netWork } from "../src/utils/workNet";

describe("netWork", () => {
  it("خصم ساعتين + أوفر ساعتين = يومين كاملين", () => {
    const r = netWork([
      { base: 8, actual: 6 },
      { base: 8, actual: 10 },
    ])!;
    expect(r).toMatchObject({ deficit: 2, overtime: 2, net: 0, fullDays: 2, extraHours: 0 });
  });
  it("الخصم أكتر من الأوفر", () => {
    const r = netWork([{ base: 8, actual: 7 }, { base: 8, actual: 8 }, { base: 8, actual: 8 }])!;
    expect(r).toMatchObject({ net: -1, fullDays: 2, extraHours: 7 });
  });
  it("فاضي", () => expect(netWork([])).toBeNull());
});
