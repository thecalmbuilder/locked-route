// Everything that talks to the network. It has no DOM dependencies, so the same
// code runs in the browser (signing with a wallet) and in Node (scripts/web-check).
import { rpc, nativeToScVal } from "@stellar/stellar-sdk";
import type { AssembledTransaction, Result } from "@stellar/stellar-sdk/contract";
import { Client, type ContractEvent, type Deal, type DealTerms } from "../contract";
import { CONTRACT_ID, NETWORK_PASSPHRASE, RPC_URL } from "../config";
import { describeError } from "./errors";
import { archivedForDeal, historyComplete, mergeById, type EventArchive } from "./history";

/** Signs a transaction envelope. The wallet kit and a test keypair both fit. */
export type Signer = (
  xdr: string,
  opts?: { networkPassphrase?: string; address?: string },
) => Promise<{ signedTxXdr: string; signerAddress?: string }>;

export const server = new rpc.Server(RPC_URL);

export function client(publicKey?: string, signTransaction?: Signer): Client {
  return new Client({
    contractId: CONTRACT_ID,
    networkPassphrase: NETWORK_PASSPHRASE,
    rpcUrl: RPC_URL,
    publicKey,
    signTransaction,
  });
}

const reader = client();

// The SDK reports a contract error by its doc comment. Map it back to the
// error's name so `describeError` can phrase it for people.
const errorNames = new Map<string, string>(
  reader.spec.errorCases().map((c) => [c.doc.toString().trim(), c.name.toString()]),
);

function contractError(err: unknown): string {
  const message = (err as { message?: string })?.message?.trim() ?? "";
  return describeError(errorNames.get(message) ?? err);
}

export async function getDeal(id: bigint): Promise<Deal> {
  const tx = await reader.get_deal({ id });
  return unwrap(tx.result);
}

export async function dealCount(): Promise<bigint> {
  const tx = await reader.deal_count();
  return tx.result;
}

export interface Activity {
  id: string;
  event: ContractEvent;
  at: Date;
  txHash: string;
  ledger: number;
}

/**
 * The event archive the site is deployed with (see .github/workflows/archive.yml),
 * or null when there is none, such as on the dev server or in Node.
 */
async function loadArchive(): Promise<EventArchive | null> {
  if (typeof document === "undefined") return null;
  try {
    const res = await fetch(new URL(`history/${CONTRACT_ID}.json`, document.baseURI));
    if (!res.ok) return null;
    const archive = (await res.json()) as EventArchive;
    return archive.contractId === CONTRACT_ID ? archive : null;
  } catch {
    return null;
  }
}

/** The deal's events still held by the public RPC, about the last seven days. */
async function liveActivity(dealTopic: string): Promise<Activity[]> {
  const health = await server.getHealth();
  const filters: rpc.Api.EventFilter[] = [{ type: "contract", contractIds: [CONTRACT_ID], topics: [["*", dealTopic]] }];
  const items: Activity[] = [];
  // The retention window slides forward every few seconds, so start a little
  // inside it or the node rejects the request.
  let res = await server.getEvents({ filters, startLedger: health.oldestLedger + 100, limit: 200 });
  for (let page = 0; page < 40; page++) {
    for (const e of res.events) {
      const event = reader.parseEvent(e.topic, e.value);
      if (event) items.push({ id: e.id, event, at: new Date(e.ledgerClosedAt), txHash: e.txHash, ledger: e.ledger });
    }
    // A cursor encodes the scan position; its high 32 bits are the ledger.
    const scanned = Number(BigInt(res.cursor.split("-")[0]) >> 32n);
    if (!res.cursor || scanned >= res.latestLedger) break;
    res = await server.getEvents({ filters, cursor: res.cursor, limit: 200 });
  }
  return items;
}

/**
 * The deal's history, rebuilt from contract events: the site's archive of
 * older events plus what the public RPC still holds. `complete` is false when
 * the deal's creation is missing or the archive has a gap after it.
 */
export async function getActivity(id: bigint): Promise<{ items: Activity[]; complete: boolean }> {
  const dealTopic = nativeToScVal(id, { type: "u64" }).toXDR("base64");
  const [archive, live] = await Promise.allSettled([loadArchive(), liveActivity(dealTopic)]);
  const saved = archive.status === "fulfilled" ? archive.value : null;
  if (live.status === "rejected" && !saved) throw live.reason;

  const archived: Activity[] = [];
  for (const e of archivedForDeal(saved, dealTopic)) {
    const event = reader.parseEvent(e.topic, e.value);
    if (event) archived.push({ id: e.id, event, at: new Date(e.ledgerClosedAt), txHash: e.txHash, ledger: e.ledger });
  }
  const items = mergeById(archived, live.status === "fulfilled" ? live.value : []);
  const complete = historyComplete(
    items.map((a) => ({ name: a.event.name, ledger: a.ledger })),
    saved?.gaps ?? [],
  );
  return { items, complete };
}

// ----- Writes ----------------------------------------------------------------------

export interface Sent {
  txHash: string;
}

/**
 * Simulates, signs and sends a contract call, then waits for the result.
 * A contract error found in simulation is thrown before the wallet is asked
 * to sign, with a message the page can show as it is.
 */
export async function send<T>(tx: AssembledTransaction<Result<T>>): Promise<Sent & { value: T }> {
  const sim = tx.result;
  if (sim && typeof sim === "object" && "isErr" in sim && sim.isErr()) {
    throw new Error(contractError(sim.unwrapErr()));
  }
  try {
    const sent = await tx.signAndSend();
    const hash = sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash ?? "";
    return { txHash: hash, value: unwrap(sent.result) };
  } catch (e) {
    throw new Error(describeError(e), { cause: e });
  }
}

export function signed(address: string, signer: Signer): Client {
  return client(address, signer);
}

export async function createDeal(address: string, signer: Signer, terms: DealTerms): Promise<Sent & { id: bigint }> {
  const res = await send(await signed(address, signer).create_deal({ provider: address, terms }));
  return { txHash: res.txHash, id: res.value };
}

function unwrap<T>(r: Result<T>): T {
  if (r.isErr()) throw new Error(contractError(r.unwrapErr()));
  return r.unwrap();
}

