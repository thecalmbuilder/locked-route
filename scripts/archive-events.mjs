#!/usr/bin/env node
// Saves every event of the deployed contract to <dir>/<contract id>.json, so
// the website can show a deal's history after the public RPC has dropped it.
// The public testnet RPC keeps about seven days of events; run this at least
// once in that window (the archive workflow runs it daily).
//
//   node scripts/archive-events.mjs <dir>
//
// It adds to the file already in <dir>, keeps each event once (by its ID), and
// records a gap if the RPC no longer holds the ledgers since the last run.
// No keys are needed: it only reads public data.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RPC = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.argv[2];
if (!dir) {
  console.error("usage: node scripts/archive-events.mjs <dir>");
  process.exit(2);
}

const deployment = JSON.parse(readFileSync(join(ROOT, "deployments", "testnet.json"), "utf8"));
const contractId = deployment.contract_id;
const file = join(dir, `${contractId}.json`);

async function call(method, params) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(RPC, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const body = await res.json();
      if (body.error) throw new Error(`${method}: ${JSON.stringify(body.error)}`);
      return body.result;
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

const archive = existsSync(file)
  ? JSON.parse(readFileSync(file, "utf8"))
  : { contractId, network: "testnet", firstLedger: null, throughLedger: null, gaps: [], events: [] };
if (archive.contractId !== contractId) throw new Error(`${file} belongs to ${archive.contractId}`);

const health = await call("getHealth");
// The window slides forward every few seconds, so start a little inside it.
const oldest = health.oldestLedger + 100;
let start = oldest;
if (archive.throughLedger !== null) {
  // Go back a little to overlap the last run; events are kept once by ID.
  const resume = archive.throughLedger - 100;
  if (resume >= oldest) start = resume;
  else archive.gaps.push([archive.throughLedger + 1, oldest - 1]);
}
if (archive.firstLedger === null) archive.firstLedger = start;

const seen = new Set(archive.events.map((e) => e.id));
const filters = [{ type: "contract", contractIds: [contractId] }];
let added = 0;
let res = await call("getEvents", { startLedger: start, filters, pagination: { limit: 1000 } });
for (let page = 0; page < 10_000; page++) {
  for (const e of res.events) {
    if (e.inSuccessfulContractCall === false || seen.has(e.id)) continue;
    seen.add(e.id);
    archive.events.push({
      id: e.id,
      ledger: e.ledger,
      ledgerClosedAt: e.ledgerClosedAt,
      txHash: e.txHash,
      topic: e.topic,
      value: e.value,
    });
    added++;
  }
  // A cursor encodes the scan position; its high 32 bits are the ledger.
  const scanned = res.cursor ? Number(BigInt(res.cursor.split("-")[0]) >> 32n) : res.latestLedger;
  if (!res.cursor || scanned >= res.latestLedger) {
    archive.throughLedger = res.latestLedger;
    break;
  }
  res = await call("getEvents", { filters, pagination: { cursor: res.cursor, limit: 1000 } });
}

archive.events.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
mkdirSync(dir, { recursive: true });
writeFileSync(file, JSON.stringify(archive, null, 1) + "\n");
console.log(
  `${contractId}: ${added} new events, ${archive.events.length} in total, ledgers ${archive.firstLedger} to ${archive.throughLedger}` +
    (archive.gaps.length ? `, gaps ${JSON.stringify(archive.gaps)}` : ""),
);
