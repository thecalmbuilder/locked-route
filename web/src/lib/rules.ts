// What a deal’s state means in words, and which steps the connected account can
// take. This mirrors the contract’s own checks so the page never offers a
// button the contract would reject; the contract remains the authority.
import type { Deal, Stage } from "../contract";
import { dateTime, duration, percent, until } from "./format";

export type Role = "provider" | "client" | "payout" | "agent" | "resolver";

export function rolesOf(deal: Deal, address: string | null): Set<Role> {
  const roles = new Set<Role>();
  if (!address) return roles;
  if (deal.provider === address) roles.add("provider");
  if (deal.client === address) roles.add("client");
  if (deal.payout === address) roles.add("payout");
  if (deal.agent === address) roles.add("agent");
  if (deal.resolver === address) roles.add("resolver");
  return roles;
}

export function isFinal(st: Stage): boolean {
  return st.status.tag === "Paid" || st.status.tag === "Refunded" || st.status.tag === "Split";
}

/** Money still held for this deal. */
export function held(deal: Deal): bigint {
  if (deal.status.tag !== "Funded") return 0n;
  return deal.stages.filter((s) => !isFinal(s)).reduce((sum, s) => sum + s.amount, 0n);
}

export function deadline(deal: Deal, st: Stage): number | null {
  return deal.funded_at === null ? null : Number(deal.funded_at + st.deliver_within);
}

/** When anyone may release this stage, if it is on its way to the provider. */
export function releasableAt(deal: Deal, st: Stage): number | null {
  if (st.status.tag === "Approved") return Number(st.status.values[0]);
  if (st.status.tag === "Delivered") return Number(st.status.values[0] + deal.silence_window);
  return null;
}

export type Tone = "waiting" | "ready" | "attention" | "done";

export interface StageView {
  status: string;
  detail: string;
  tone: Tone;
}

export function stageView(deal: Deal, st: Stage, now: number): StageView {
  const due = deadline(deal, st);
  switch (st.status.tag) {
    case "Pending":
      if (due === null) return { status: "Not funded yet", detail: `Delivery is due within ${duration(st.deliver_within)} of funding.`, tone: "waiting" };
      return now > due
        ? { status: "Delivery deadline passed", detail: `Anyone can now refund this stage to the client. It was due ${dateTime(due)}.`, tone: "ready" }
        : { status: "Waiting for delivery", detail: `The provider must claim delivery by ${dateTime(due)} (${until(due, now)}).`, tone: "waiting" };
    case "Delivered": {
      const at = releasableAt(deal, st)!;
      return now >= at
        ? { status: "Delivered, client silent", detail: "The client said nothing during the silence window, so anyone can release the payment now. Until someone does, the client can still freeze it.", tone: "ready" }
        : { status: "Delivered", detail: `The client can approve or freeze it. Without an answer, anyone can release it from ${dateTime(at)} (${until(at, now)}).`, tone: "attention" };
    }
    case "Approved": {
      const at = releasableAt(deal, st)!;
      return now >= at
        ? { status: "Approved", detail: "The waiting period is over. Anyone can release the payment now. Until someone does, the client can still freeze it.", tone: "ready" }
        : { status: "Approved", detail: `Payment can be released from ${dateTime(at)} (${until(at, now)}). The client can freeze it until it is paid.`, tone: "attention" };
    }
    case "Disputed":
      return {
        status: "Frozen",
        detail: deal.resolver
          ? "The client froze this stage. It ends in a split both sides agree on, a split the resolver decides, or a refund from the provider."
          : "The client froze this stage. With no resolver, only a split both sides agree on or a refund from the provider can end it.",
        tone: "attention",
      };
    case "Paid":
      return { status: "Paid", detail: "Paid to the payout address and the agent.", tone: "done" };
    case "Refunded":
      return { status: "Refunded", detail: "Returned to the client.", tone: "done" };
    case "Split": {
      const bps = st.status.values[0];
      return { status: "Split", detail: `${percent(bps)} to the provider side, ${percent(10_000 - bps)} to the client.`, tone: "done" };
    }
  }
}

export type StageActionId =
  | "deliver"
  | "approve"
  | "freeze"
  | "release"
  | "claim_refund"
  | "refund_stage"
  | "offer"
  | "accept"
  | "resolve";

export interface StageAction {
  id: StageActionId;
  label: string;
  primary: boolean;
}

/** Steps the connected account can take on one stage, most useful first. */
export function stageActions(deal: Deal, st: Stage, roles: Set<Role>, connected: boolean, now: number): StageAction[] {
  if (deal.status.tag !== "Funded" || isFinal(st) || !connected) return [];
  const out: StageAction[] = [];
  const tag = st.status.tag;
  const due = deadline(deal, st);
  const ready = releasableAt(deal, st);
  const party = roles.has("client") || roles.has("provider");

  if (ready !== null && now >= ready) out.push({ id: "release", label: "Release the payment", primary: true });
  if (tag === "Pending" && due !== null && now > due) out.push({ id: "claim_refund", label: "Refund the client", primary: true });
  if (roles.has("provider") && tag === "Pending" && due !== null && now <= due)
    out.push({ id: "deliver", label: "Mark as delivered", primary: true });
  if (roles.has("client") && (tag === "Pending" || tag === "Delivered"))
    out.push({ id: "approve", label: tag === "Pending" ? "Approve before delivery" : "Approve", primary: tag === "Delivered" });
  if (roles.has("client") && (tag === "Delivered" || tag === "Approved")) out.push({ id: "freeze", label: "Freeze", primary: false });
  if (roles.has("resolver") && tag === "Disputed") out.push({ id: "resolve", label: "Decide the split", primary: true });

  const offerFromOther = st.offer_by !== null && party && !(
    (roles.has("client") && st.offer_by === deal.client) ||
    (roles.has("provider") && st.offer_by === deal.provider)
  );
  if (offerFromOther) out.push({ id: "accept", label: `Accept the ${percent(st.offer_bps)} split`, primary: true });
  if (party) out.push({ id: "offer", label: "Offer a split", primary: false });
  if (roles.has("provider")) out.push({ id: "refund_stage", label: "Refund this stage", primary: false });
  return out;
}

/** `floor(amount * bps / 10000)`, computed the same way as the contract's `bps_of`. */
export function bpsOf(amount: bigint, bps: number): bigint {
  const b = BigInt(bps);
  return (amount / 10_000n) * b + ((amount % 10_000n) * b) / 10_000n;
}

export interface CancelLine {
  index: number;
  toClient: bigint;
  toProviderSide: bigint;
  /** The delivery deadline has passed, so the stage goes back in full. */
  overdue: boolean;
}

export interface CancelPreview {
  lines: CancelLine[];
  toClient: bigint;
  toProviderSide: bigint;
}

/**
 * What the client's `cancel_deal` would do now, mirroring the contract: each
 * stage not yet delivered goes back to the client at its fixed rate, or in
 * full once its deadline has passed. Null when the contract would refuse.
 */
export function cancelPreview(deal: Deal, now: number): CancelPreview | null {
  if (deal.status.tag !== "Funded") return null;
  const lines: CancelLine[] = [];
  deal.stages.forEach((st, index) => {
    if (st.status.tag !== "Pending") return;
    const due = deadline(deal, st);
    const overdue = due !== null && now > due;
    const fee = overdue ? 0n : bpsOf(st.amount, 10_000 - st.cancel_refund_bps);
    lines.push({ index, toClient: st.amount - fee, toProviderSide: fee, overdue });
  });
  if (lines.length === 0) return null;
  return {
    lines,
    toClient: lines.reduce((sum, l) => sum + l.toClient, 0n),
    toProviderSide: lines.reduce((sum, l) => sum + l.toProviderSide, 0n),
  };
}

export function offerText(deal: Deal, st: Stage): string | null {
  if (!st.offer_by) return null;
  const who = st.offer_by === deal.client ? "The client" : "The provider";
  return `${who} offered a split: ${percent(st.offer_bps)} to the provider side, ${percent(10_000 - st.offer_bps)} to the client.`;
}
