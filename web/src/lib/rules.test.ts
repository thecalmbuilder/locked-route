import { describe, expect, it } from "vitest";
import type { Deal, Stage, StageStatus } from "../contract";
import { bpsOf, cancelPreview, held, rolesOf, stageActions, stageView } from "./rules";

const CLIENT = "GCLIENT";
const PROVIDER = "GPROVIDER";
const RESOLVER = "GRESOLVER";
const FUNDED_AT = 1_000_000;

function stage(status: StageStatus, offer?: { by: string; bps: number }, cancelRefundBps = 7_500): Stage {
  return {
    amount: 1_000n,
    deliver_within: 100n,
    cancel_refund_bps: cancelRefundBps,
    status,
    offer_by: offer?.by ?? null,
    offer_bps: offer?.bps ?? 0,
  };
}

function deal(stages: Stage[], status: Deal["status"] = { tag: "Funded", values: undefined }): Deal {
  return {
    id: 1n,
    provider: PROVIDER,
    payout: "GPAYOUT",
    client: CLIENT,
    agent: null,
    agent_bps: 0,
    resolver: RESOLVER,
    token: "CTOKEN",
    total: BigInt(stages.length) * 1_000n,
    stages,
    release_delay: 10n,
    silence_window: 50n,
    route_change_delay: 20n,
    fund_by: 2_000_000n,
    funded_at: BigInt(FUNDED_AT),
    pending_payout: null,
    pending_payout_at: null,
    status,
  };
}

const ids = (d: Deal, roles: string | null, now: number, i = 0) =>
  stageActions(d, d.stages[i], rolesOf(d, roles), true, now).map((a) => a.id);

describe("stageActions", () => {
  const pending = deal([stage({ tag: "Pending", values: undefined })]);

  it("lets the provider deliver up to the deadline, and anyone refund after it", () => {
    expect(ids(pending, PROVIDER, FUNDED_AT + 100)).toContain("deliver");
    expect(ids(pending, PROVIDER, FUNDED_AT + 101)).not.toContain("deliver");
    expect(ids(pending, "GSTRANGER", FUNDED_AT + 100)).not.toContain("claim_refund");
    expect(ids(pending, "GSTRANGER", FUNDED_AT + 101)).toEqual(["claim_refund"]);
  });

  it("offers release to anyone only once the silence window has passed", () => {
    const d = deal([stage({ tag: "Delivered", values: [BigInt(FUNDED_AT)] })]);
    expect(ids(d, "GSTRANGER", FUNDED_AT + 49)).toEqual([]);
    expect(ids(d, "GSTRANGER", FUNDED_AT + 50)).toEqual(["release"]);
    expect(ids(d, CLIENT, FUNDED_AT + 1)).toEqual(expect.arrayContaining(["approve", "freeze", "offer"]));
  });

  it("offers release after approval only at release_at", () => {
    const d = deal([stage({ tag: "Approved", values: [BigInt(FUNDED_AT + 10)] })]);
    expect(ids(d, "GSTRANGER", FUNDED_AT + 9)).toEqual([]);
    expect(ids(d, "GSTRANGER", FUNDED_AT + 10)).toEqual(["release"]);
  });

  it("gives the resolver one action, on a frozen stage only", () => {
    const frozen = deal([stage({ tag: "Disputed", values: undefined })]);
    expect(ids(frozen, RESOLVER, FUNDED_AT)).toEqual(["resolve"]);
    expect(ids(pending, RESOLVER, FUNDED_AT)).toEqual([]);
  });

  it("lets only the other party accept an offer", () => {
    const d = deal([stage({ tag: "Disputed", values: undefined }, { by: CLIENT, bps: 6_000 })]);
    expect(ids(d, PROVIDER, FUNDED_AT)).toContain("accept");
    expect(ids(d, CLIENT, FUNDED_AT)).not.toContain("accept");
  });

  it("offers nothing on settled stages, unfunded deals or without a wallet", () => {
    expect(ids(deal([stage({ tag: "Paid", values: undefined })]), PROVIDER, FUNDED_AT)).toEqual([]);
    const open = { ...pending, status: { tag: "Open", values: undefined } as Deal["status"], funded_at: null };
    expect(ids(open, PROVIDER, FUNDED_AT)).toEqual([]);
    expect(stageActions(pending, pending.stages[0], new Set(), false, FUNDED_AT + 500)).toEqual([]);
  });
});

describe("held and stageView", () => {
  it("counts only open stages of a funded deal", () => {
    const d = deal([stage({ tag: "Paid", values: undefined }), stage({ tag: "Pending", values: undefined })]);
    expect(held(d)).toBe(1_000n);
    expect(held({ ...d, status: { tag: "Closed", values: undefined } })).toBe(0n);
  });

  it("describes a passed deadline as ready for a refund", () => {
    const d = deal([stage({ tag: "Pending", values: undefined })]);
    expect(stageView(d, d.stages[0], FUNDED_AT + 101).status).toBe("Delivery deadline passed");
  });
});

describe("cancelPreview", () => {
  const pending = { tag: "Pending", values: undefined } as const;

  it("returns each undelivered stage at its rate and skips the rest", () => {
    const d = deal([
      stage(pending),
      stage({ tag: "Delivered", values: [BigInt(FUNDED_AT)] }),
      stage(pending, undefined, 0),
    ]);
    const p = cancelPreview(d, FUNDED_AT + 10)!;
    expect(p.lines.map((l) => [l.index, l.toClient, l.toProviderSide])).toEqual([
      [0, 750n, 250n],
      [2, 0n, 1_000n],
    ]);
    expect([p.toClient, p.toProviderSide]).toEqual([750n, 1_250n]);
  });

  it("charges no fee once the delivery deadline has passed", () => {
    const d = deal([stage(pending)]);
    expect(cancelPreview(d, FUNDED_AT + 100)!.toProviderSide).toBe(250n);
    const late = cancelPreview(d, FUNDED_AT + 101)!;
    expect([late.toClient, late.toProviderSide, late.lines[0].overdue]).toEqual([1_000n, 0n, true]);
  });

  it("is null when the contract would refuse", () => {
    expect(cancelPreview(deal([stage({ tag: "Paid", values: undefined })]), FUNDED_AT)).toBeNull();
    expect(cancelPreview(deal([stage(pending)], { tag: "Open", values: undefined }), FUNDED_AT)).toBeNull();
  });

  it("rounds the same way as the contract", () => {
    expect(bpsOf(12_345_678_901n, 3_333)).toBe((12_345_678_901n * 3_333n) / 10_000n);
  });
});
