import { describe, expect, it } from "vitest";
import { duration, formatDate, parseXlm, percent, xlm } from "./format";

describe("xlm", () => {
  it("formats stroops with seven decimals, dropping trailing zeros", () => {
    expect(xlm(10_000_000n)).toBe("1 XLM");
    expect(xlm(12_345_678_900n)).toBe("1,234.56789 XLM");
    expect(xlm(1n)).toBe("0.0000001 XLM");
    expect(xlm(0n, false)).toBe("0");
  });
});

describe("parseXlm", () => {
  it("accepts positive amounts with up to seven decimals", () => {
    expect(parseXlm("1")).toBe(10_000_000n);
    expect(parseXlm("1,234.5")).toBe(12_345_000_000n);
    expect(parseXlm("0.0000001")).toBe(1n);
  });
  it("rejects zero, negatives, too many decimals and text", () => {
    for (const bad of ["0", "-1", "1.00000001", "abc", "", "1.2.3"]) expect(parseXlm(bad)).toBeNull();
  });
  it("round-trips with xlm", () => {
    for (const v of [1n, 999n, 10_000_000n, 123_456_789_012n]) expect(parseXlm(xlm(v, false))).toBe(v);
  });
});

describe("duration", () => {
  it("uses the two largest units in words", () => {
    expect(duration(20)).toBe("20 seconds");
    expect(duration(3_600)).toBe("1 hour");
    expect(duration(90_061)).toBe("1 day 1 hour");
    expect(duration(14 * 86_400)).toBe("14 days");
  });
});

describe("percent", () => {
  it("turns basis points into a percentage", () => {
    expect(percent(1_000)).toBe("10%");
    expect(percent(3_333)).toBe("33.33%");
  });
});

describe("formatDate", () => {
  it("writes the date the US way", () => {
    expect(formatDate(new Date(2026, 11, 18, 16, 32))).toMatch(/^Dec 18, 2026, 4:32\sPM$/);
  });
});
