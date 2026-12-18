import { describe, expect, it } from "vitest";
import { TEMPLATES, stageName } from "./templates";
import { parseXlm } from "./format";

const YEAR = 365 * 86_400;

describe("templates", () => {
  it.each(TEMPLATES.map((t) => [t.name, t] as const))("%s passes the contract's validation rules", (_, t) => {
    expect(t.stages.length).toBeGreaterThanOrEqual(1);
    expect(t.stages.length).toBeLessThanOrEqual(12);
    for (const s of t.stages) {
      expect(parseXlm(s.amount)).not.toBeNull();
      expect(s.deliverWithin).toBeGreaterThan(0);
      expect(s.deliverWithin).toBeLessThanOrEqual(YEAR);
    }
    for (const d of [t.releaseDelay, t.silenceWindow, t.routeChangeDelay, t.fundWithin]) {
      expect(d).toBeGreaterThan(0);
      expect(d).toBeLessThanOrEqual(YEAR);
    }
    expect(Number(t.agentPercent)).toBeLessThanOrEqual(50);
  });

  it("the investment migration template names a resolver and an agent", () => {
    const t = TEMPLATES.find((x) => x.id === "migration")!;
    expect(t.useResolver && t.useAgent).toBe(true);
    expect(t.stages.map((s) => s.name)).toEqual(["Due diligence", "Government filing", "Approval in principle", "Completion"]);
  });

  it("uses template names only when the stage count matches", () => {
    expect(stageName("migration", 1, 4)).toBe("Stage 2: Government filing");
    expect(stageName("migration", 1, 3)).toBe("Stage 2");
    expect(stageName(null, 0, 1)).toBe("Stage 1");
  });
});
