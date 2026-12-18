// Drives the site's own chain code against the deployed contract on testnet.
// The browser signs with a wallet; this test signs the same transactions with
// fresh testnet keys, so everything but the wallet prompt is exercised.
// Run with `npm run test:testnet` (about two minutes).
import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { basicNodeSigner } from "@stellar/stellar-sdk/contract";
import { NETWORK_PASSPHRASE, TOKEN_ID } from "../config";
import { createDeal, getActivity, getDeal, send, signed, type Signer } from "./chain";

const STAGE = 10_0000000n; // 10 XLM

async function account(): Promise<{ address: string; signer: Signer }> {
  const kp = Keypair.random();
  const res = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!res.ok) throw new Error(`Friendbot refused ${kp.publicKey()}: ${res.status}`);
  return { address: kp.publicKey(), signer: basicNodeSigner(kp, NETWORK_PASSPHRASE).signTransaction as Signer };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("deal flow on testnet through web/src/lib/chain.ts", () => {
  it("creates, funds, delivers, approves and releases a deal, and reads its history", async () => {
    const [provider, client, payout, agent, resolver, stranger] = await Promise.all([1, 2, 3, 4, 5, 6].map(account));

    const { id } = await createDeal(provider.address, provider.signer, {
      payout: payout.address,
      client: client.address,
      agent: agent.address,
      agent_bps: 1_000,
      resolver: resolver.address,
      token: TOKEN_ID,
      stages: [{ amount: STAGE, deliver_within: 600n, cancel_refund_bps: 5_000 }],
      release_delay: 20n,
      silence_window: 30n,
      route_change_delay: 30n,
      fund_by: BigInt(Math.floor(Date.now() / 1000) + 3_600),
    });
    expect((await getDeal(id)).status.tag).toBe("Open");

    // A tampered page that names another payout address is stopped before signing.
    await expect(
      send(await signed(client.address, client.signer).fund({ id, client: client.address, expected_payout: stranger.address, expected_total: STAGE })),
    ).rejects.toThrow(/payout address does not match/);

    await send(await signed(client.address, client.signer).fund({ id, client: client.address, expected_payout: payout.address, expected_total: STAGE }));
    await send(await signed(provider.address, provider.signer).mark_delivered({ id, stage: 0 }));
    await send(await signed(client.address, client.signer).approve({ id, stage: 0 }));

    await expect(send(await signed(stranger.address, stranger.signer).release({ id, stage: 0 }))).rejects.toThrow(/waiting period/);
    await sleep(26_000);
    await send(await signed(stranger.address, stranger.signer).release({ id, stage: 0 }));

    const deal = await getDeal(id);
    expect(deal.status.tag).toBe("Closed");
    expect(deal.stages[0].status.tag).toBe("Paid");

    // Events can take a few seconds to be indexed.
    let names: string[] = [];
    for (let i = 0; i < 6 && !names.includes("DealClosed"); i++) {
      await sleep(3_000);
      names = (await getActivity(id)).items.map((a) => a.event.name);
    }
    expect(names).toEqual(expect.arrayContaining(["DealCreated", "DealFunded", "Delivered", "Approved", "Released", "DealClosed"]));
  });
});
