// Everything that talks to the network. It has no DOM dependencies, so the same
// code runs in the browser (signing with a wallet) and in Node (scripts/web-check).
import { rpc, nativeToScVal } from "@stellar/stellar-sdk";
import type { AssembledTransaction, Result } from "@stellar/stellar-sdk/contract";
import { Client, type ContractEvent, type Deal, type DealTerms } from "../contract";
import { CONTRACT_ID, NETWORK_PASSPHRASE, RPC_URL } from "../config";
import { describeError } from "./errors";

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
  event: ContractEvent;
  at: Date;
  txHash: string;
  ledger: number;
}

/**
 * The deal's history, rebuilt from contract events. The public testnet RPC keeps
 * about seven days of events and scans a limited number of ledgers per request,
 * so this pages through the whole window with the returned cursor. `complete`
 * is false when the deal's creation is older than the window.
 */
export async function getActivity(id: bigint): Promise<{ items: Activity[]; complete: boolean }> {
  const health = await server.getHealth();
  const filters: rpc.Api.EventFilter[] = [
    { type: "contract", contractIds: [CONTRACT_ID], topics: [["*", nativeToScVal(id, { type: "u64" }).toXDR("base64")]] },
  ];
  const items: Activity[] = [];
  // The retention window slides forward every few seconds, so start a little
  // inside it or the node rejects the request.
  let res = await server.getEvents({ filters, startLedger: health.oldestLedger + 100, limit: 200 });
  for (let page = 0; page < 40; page++) {
    for (const e of res.events) {
      const event = reader.parseEvent(e.topic, e.value);
      if (event) items.push({ event, at: new Date(e.ledgerClosedAt), txHash: e.txHash, ledger: e.ledger });
    }
    // A cursor encodes the scan position; its high 32 bits are the ledger.
    const scanned = Number(BigInt(res.cursor.split("-")[0]) >> 32n);
    if (!res.cursor || scanned >= res.latestLedger) break;
    res = await server.getEvents({ filters, cursor: res.cursor, limit: 200 });
  }
  return { items, complete: items.some((a) => a.event.name === "DealCreated") };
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

