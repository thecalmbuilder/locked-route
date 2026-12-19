// The event archive kept by .github/workflows/archive.yml. The public testnet
// RPC keeps about seven days of events; the archive keeps every event of the
// contract from the day it started, so a deal's history stays complete.

export interface ArchivedEvent {
  id: string;
  ledger: number;
  ledgerClosedAt: string;
  txHash: string;
  /** Base64 XDR of each topic. The second topic is the deal ID. */
  topic: string[];
  /** Base64 XDR of the event data. */
  value: string;
}

export interface EventArchive {
  contractId: string;
  firstLedger: number | null;
  throughLedger: number | null;
  /** Ledger ranges [from, to] the archive missed because no run happened in time. */
  gaps: [number, number][];
  events: ArchivedEvent[];
}

/** The archived events of one deal, given its ID as a base64 XDR topic. */
export function archivedForDeal(archive: EventArchive | null, dealTopic: string): ArchivedEvent[] {
  return archive ? archive.events.filter((e) => e.topic[1] === dealTopic) : [];
}

/** Joins two lists of events, keeping each event ID once. */
export function mergeById<T extends { id: string }>(first: T[], second: T[]): T[] {
  const seen = new Set(first.map((e) => e.id));
  return [...first, ...second.filter((e) => !seen.has(e.id))];
}

/**
 * A deal's history is complete when its creation event is present and the
 * archive missed no ledgers after it.
 */
export function historyComplete(
  items: { name: string; ledger: number }[],
  gaps: [number, number][],
): boolean {
  const created = items.find((i) => i.name === "DealCreated");
  if (!created) return false;
  return !gaps.some(([, to]) => to >= created.ledger);
}
