import { describe, expect, it } from "vitest";
import { MAX_STAGE_NAME, TEMPLATES, stageName, stageNamesQuery } from "./templates";
import { parseXlm } from "./format";

const YEAR = 365 * 86_400;
const filled = TEMPLATES.filter((t) => t.id !== "blank");
const blank = TEMPLATES.find((t) => t.id === "blank")!;

describe("templates", () => {
  it.each(filled.map((t) => [t.name, t] as const))("%s passes the contract's validation rules", (_, t) => {
    expect(t.stages.length).toBeGreaterThanOrEqual(1);
    expect(t.stages.length).toBeLessThanOrEqual(12);
    for (const s of t.stages) {
      expect(parseXlm(s.amount)).not.toBeNull();
      expect(s.deliverWithin).toBeGreaterThan(0);
      expect(s.deliverWithin).toBeLessThanOrEqual(YEAR);
      expect(Number(s.cancelRefund)).toBeGreaterThanOrEqual(0);
      expect(Number(s.cancelRefund)).toBeLessThanOrEqual(100);
      expect(s.cancelRefund).toMatch(/^\d{1,3}$/);
    }
    for (const d of [t.releaseDelay, t.silenceWindow, t.routeChangeDelay, t.fundWithin]) {
      expect(d).toBeGreaterThan(0);
      expect(d).toBeLessThanOrEqual(YEAR);
    }
    expect(Number(t.agentPercent)).toBeLessThanOrEqual(50);
  });

  it("offers a blank deal that starts with every term empty", () => {
    expect(blank.stages).toEqual([{ name: "", amount: "", deliverWithin: null, cancelRefund: "" }]);
    expect([blank.releaseDelay, blank.silenceWindow, blank.routeChangeDelay, blank.fundWithin]).toEqual([null, null, null, null]);
    expect(blank.useAgent || blank.useResolver).toBe(false);
  });

  it("has unique ids", () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
  });
});

describe("stage names in the deal link", () => {
  const link = (q: string) => new URLSearchParams(q);

  it("round-trips the names the provider typed", () => {
    const q = stageNamesQuery(["Design", "Build & test", ""]);
    expect(stageName(link(q), 0, 3)).toBe("Stage 1: Design");
    expect(stageName(link(q), 1, 3)).toBe("Stage 2: Build & test");
    expect(stageName(link(q), 2, 3)).toBe("Stage 3");
  });

  it("adds nothing to the link when no stage is named", () => {
    expect(stageNamesQuery(["", "  "])).toBe("");
  });

  it("ignores names whose count does not match the deal", () => {
    expect(stageName(link("?s=Design&s=Build"), 0, 3)).toBe("Stage 1");
  });

  it("still reads older links that name a template", () => {
    expect(stageName(link("?t=demo"), 0, 1)).toBe("Stage 1: Demo stage");
    expect(stageName(link("?t=unknown"), 0, 1)).toBe("Stage 1");
  });

  it("cuts a long name", () => {
    const long = "x".repeat(200);
    expect(stageName(link(`?s=${long}`), 0, 1)).toBe(`Stage 1: ${"x".repeat(MAX_STAGE_NAME)}`);
  });
});
