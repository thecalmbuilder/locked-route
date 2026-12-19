import { describe, expect, it } from "vitest";
import { archivedForDeal, historyComplete, mergeById, type EventArchive } from "./history";

const deal0 = "AAAABQAAAAAAAAAA";
const deal1 = "AAAABQAAAAAAAAAB";

function archive(): EventArchive {
  const ev = (id: string, ledger: number, deal: string) => ({
    id,
    ledger,
    ledgerClosedAt: "2026-12-18T22:15:35Z",
    txHash: "aa",
    topic: ["AAAADwAAAAxkZWFsX2NyZWF0ZWQ=", deal],
    value: "",
  });
  return {
    contractId: "C",
    firstLedger: 10,
    throughLedger: 50,
    gaps: [],
    events: [ev("1", 10, deal0), ev("2", 20, deal1), ev("3", 30, deal0)],
  };
}

describe("archivedForDeal", () => {
  it("keeps only the events whose second topic is the deal ID", () => {
    expect(archivedForDeal(archive(), deal0).map((e) => e.id)).toEqual(["1", "3"]);
    expect(archivedForDeal(archive(), deal1).map((e) => e.id)).toEqual(["2"]);
  });

  it("returns nothing without an archive", () => {
    expect(archivedForDeal(null, deal0)).toEqual([]);
  });
});

describe("mergeById", () => {
  it("keeps each event once when the archive and the RPC overlap", () => {
    const merged = mergeById([{ id: "1" }, { id: "2" }], [{ id: "2" }, { id: "3" }]);
    expect(merged.map((e) => e.id)).toEqual(["1", "2", "3"]);
  });
});

describe("historyComplete", () => {
  const items = [
    { name: "DealCreated", ledger: 100 },
    { name: "DealFunded", ledger: 120 },
  ];

  it("is complete with the creation event and no gap", () => {
    expect(historyComplete(items, [])).toBe(true);
  });

  it("is incomplete without the creation event", () => {
    expect(historyComplete(items.slice(1), [])).toBe(false);
  });

  it("is incomplete when the archive missed ledgers after the creation", () => {
    expect(historyComplete(items, [[150, 200]])).toBe(false);
  });

  it("ignores a gap that ended before the creation", () => {
    expect(historyComplete(items, [[20, 99]])).toBe(true);
  });
});
