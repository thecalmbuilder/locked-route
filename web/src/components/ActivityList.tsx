import type { ContractEvent, Deal } from "../contract";
import type { Activity } from "../lib/chain";
import { EXPLORER } from "../config";
import { formatDate, percent, shortAddress, xlm } from "../lib/format";

export function ActivityList({ activity, deal }: { activity: { items: Activity[]; complete: boolean } | null; deal: Deal }) {
  if (!activity) return <p className="muted">Loading the deal’s history…</p>;
  // Newest first, including within one transaction, where "closed" is always
  // the last thing that happened even though the contract emits it before the
  // final settlement's own event.
  const closedLast = (x: { item: Activity }) => (x.item.event.name === "DealClosed" ? 1 : 0);
  const items = activity.items
    .map((item, order) => ({ item, order }))
    .sort((x, y) => y.item.ledger - x.item.ledger || closedLast(y) - closedLast(x) || y.order - x.order)
    .map((x) => x.item);
  return (
    <div className="stack">
      {items.length > 0 ? (
        <ol className="activity">
          {items.map((a) => (
            <li key={a.id}>
              <time dateTime={a.at.toISOString()} className="small muted">
                {formatDate(a.at)}
              </time>
              <span>{describe(a.event, deal)}</span>
              <a className="small" href={`${EXPLORER}/tx/${a.txHash}`}>
                Transaction
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">No activity found.</p>
      )}
      {!activity.complete && (
        <p className="small muted">
          Older steps may be missing here. The public testnet node keeps about seven days of history, and this site’s
          daily archive of it does not reach back to this deal’s start. The deal’s current state above is always
          complete.
        </p>
      )}
    </div>
  );
}

function stageNo(n: number | undefined): string {
  return `stage ${(n ?? 0) + 1}`;
}

/** Names an address by its role in the deal when it has one. */
function who(address: unknown, deal: Deal): string {
  const a = String(address);
  if (a === deal.client) return "the client";
  if (a === deal.provider) return "the provider";
  return shortAddress(a);
}

function describe(e: ContractEvent, deal: Deal): string {
  const d = e.data as Record<string, unknown>;
  const amount = (k: string) => xlm((d[k] as bigint | undefined) ?? 0n);
  // A deal without an agent never pays one, so the sentence leaves the agent out.
  const agentPart = deal.agent ? `, ${amount("agent_amount")} to the agent` : "";
  switch (e.name) {
    case "DealCreated":
      return `The provider created the deal for ${amount("total")}.`;
    case "DealCancelled":
      return "The provider withdrew the deal before it was paid.";
    case "DealFunded":
      return `The client paid ${amount("total")} into the contract.`;
    case "ClientCancelled": {
      const n = Number(d.stages);
      return `The client cancelled the deal. ${n} stage${n === 1 ? "" : "s"} not yet delivered ${n === 1 ? "was" : "were"} settled by the cancellation terms.`;
    }
    case "DealClosed":
      return "Every stage is settled. The deal is closed.";
    case "Delivered":
      return `The provider marked ${stageNo(d.stage as number)} delivered.`;
    case "Approved":
      return `The client approved ${stageNo(d.stage as number)}.`;
    case "Frozen":
      return `The client froze ${stageNo(d.stage as number)}.`;
    case "Released":
      return `${capital(stageNo(d.stage as number))} was paid: ${amount("payout_amount")} to the payout address${agentPart}.`;
    case "Refunded":
      return `${capital(stageNo(d.stage as number))} was refunded: ${amount("amount")} to the client.`;
    case "SettlementOffered":
      return `A split of ${stageNo(d.stage as number)} was offered: ${percent(Number(d.provider_bps))} to the provider side.`;
    case "Split":
      return `${capital(stageNo(d.stage as number))} was split: ${amount("client_amount")} to the client, ${amount("payout_amount")} to the payout address${agentPart}.`;
    case "RouteProposed":
      return `The provider proposed a new payout address, ${shortAddress(String(d.new_payout))}.`;
    case "RouteConfirmed":
      return `The client confirmed the new payout address, ${shortAddress(String(d.new_payout))}.`;
    case "RouteCancelled":
      return `The change of payout address was cancelled by ${who(d.by, deal)}.`;
    case "RouteApplied":
      return `The payout address changed to ${shortAddress(String(d.new_payout))}.`;
  }
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
