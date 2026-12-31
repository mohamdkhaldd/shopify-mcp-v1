import { describe, expect, it } from "vitest";
import { fixEnd, flipPeriod, hasPeriod, parseHour, showHour } from "../operations/src/pages/equipment/TimeBox";
import { workHours } from "../operations/src/utils/workHours";

describe("خانة من/إلى في السركي", () => {
  it("«من ٨ إلى ٣» العصر، وممكن تتحدد الفجر", () => {
    expect(fixEnd("08:00", parseHour("3")!)).toBe("15:00");
    expect(parseHour("٣ص")).toBe("03:00");
    expect(parseHour("3 م")).toBe("15:00");
    expect(parseHour("12ص")).toBe("00:00");
    expect(hasPeriod("3ص")).toBe(true);
    expect(flipPeriod("15:00")).toBe("03:00");
    expect(showHour("03:00", "08:00")).toBe("3");
    expect(showHour("00:00", "08:00")).toBe("12");
    expect(workHours("08:00", "03:00", false)).toBe(18);
  });
});
