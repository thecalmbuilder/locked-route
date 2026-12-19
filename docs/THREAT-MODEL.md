# Threat model

What Locked Route protects, who can attack it, and the worst outcome of each attack. Every row was checked against [`contracts/locked_route/src/lib.rs`](../contracts/locked_route/src/lib.rs) as deployed to `CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM`. Where a row depends on a test, the test is named.

## What is protected

The deposit a client pays into a deal. The contract may send it only to three addresses fixed in the deal:

| Exit | Receives |
|---|---|
| Client | Refunds |
| Payout address | Provider payments (the provider's share of each released stage) |
| Agent | A fixed share of each provider payment, at a rate fixed at creation |

No function pays any other address. The only exit that can change is the payout address, and only through the route change below.

## Roles and what each can do

| Role | Can do | Cannot do |
|---|---|---|
| Provider | Create a deal, withdraw it before payment, mark a stage delivered, refund a stage to the client, propose a new payout address, offer or accept a split, cancel a pending route change | Release a stage early, confirm its own route change, pay any address outside the deal |
| Client | Pay the deposit (naming the payout address and total it expects), approve a stage, freeze a delivered or approved stage until it is paid, offer or accept a split, confirm or cancel a route change, cancel the deal (each undelivered stage goes back at its fixed refund rate) | Take back a stage the provider delivered on time, unless the provider refunds it or a split gives it back. Avoid the cancellation fee on a stage still within its delivery deadline |
| Resolver (optional) | Split a frozen stage between the client and the provider side | Touch a stage that is not frozen, receive money |
| Anyone | Release a stage once its waiting time is over, refund a stage once its delivery deadline has passed, apply a confirmed route change once its waiting period is over | Any of these before the time rule allows |
| Agent, payout address | Nothing. They only receive | |

The role checks are covered by [`test/authority.rs`](../contracts/locked_route/src/test/authority.rs), which calls every signed function with every wrong signer.

## Route change

1. The provider proposes a new payout address (`propose_route`). It may not be the current payout, the client, the resolver or the contract itself.
2. The client confirms by naming the same address (`confirm_route`). A different address fails with `RouteMismatch`.
3. The waiting period fixed in the deal starts. Either party can cancel at any time before the change is applied (`cancel_route`).
4. After the waiting period, anyone can apply it (`apply_route`).

## Threats

| If this happens | The worst outcome | Where the code enforces it |
|---|---|---|
| A fake email, call or deepfake says the payment details changed | Nothing. The payout address cannot be changed off-chain | The payout changes only in `apply_route` |
| The provider's key is stolen | The thief can claim delivery (the client can freeze it), refund the client, or propose a new payout address. The proposal needs the client's confirmation of that exact address and then the waiting period, during which either side can cancel. The thief cannot send money to any other address | `propose_route`, `confirm_route`, `apply_route`; demo story 2 |
| The client's key is stolen | The thief can approve a release to the real payout address, freeze a stage, accept a split between the real exits, or cancel the deal. A cancellation settles each undelivered stage at the refund rate fixed at creation. The thief cannot pay any other address. Refunds go to the client's account, which the thief now controls, so any refund that happens can be spent by the thief | `approve`, `freeze`, `accept_settlement`, `cancel_deal`; refunds always pay `deal.client` |
| The payout account's own key is stolen | Payments released to the payout address can be spent by the thief. The contract pays the right address but cannot protect that account's wallet. A route change to a safe address takes the full waiting period | Outside the contract |
| The resolver is compromised or impersonated | A frozen stage can be split unfairly between the two real sides, anywhere from all to the client to all to the provider side. Nothing goes to a third party. Stages that are not frozen cannot be touched | `resolve` accepts only `Disputed` stages and pays through `split` |
| The client freezes a stage in bad faith | The stage's money stays in the contract and reaches neither side. With a resolver, the resolver splits it. Without one, it stays until both sides agree on a split or the provider refunds it. A freeze is possible until the stage is paid, even after its waiting time has ended, so a provider should release a due stage promptly | `freeze` accepts `Delivered` and `Approved` stages with no time check, and `release` rejects `Disputed`; test `freeze_stays_possible_until_the_stage_is_paid` |
| A stranger calls the open functions | Nothing early. Release, stranger refund and route application all check their time rule first, and every payment goes to the deal's own exits | `release`, `claim_refund`, `apply_route`; property test check I5 |
| The website is tampered with | The client's funding call names the payout address and total the client expects. If they do not match the deal, the contract rejects the payment. The signature does not cover the other terms: waiting periods, delivery deadlines, refund rates, agent and resolver. A tampered page could misstate those, so a client should check them on a block explorer before a large payment. They cannot change after creation. A tampered page could show the provider a wrong payout at creation, but the provider's wallet shows the terms being signed | `fund` checks `expected_payout` and `expected_total`; demo story 2 |
| A bug is found in the contract | Not ruled out. The contract is tested, not audited. It is small, has no admin key and no upgrade path, and the exits rule is tested with randomized call sequences | [`test/properties.rs`](../contracts/locked_route/src/test/properties.rs) |

## Design choices that limit the worst case

- **No admin, no upgrade, no fee.** No key exists that can move funds, pause the contract or change its code.
- **State before transfers.** Every function saves the new state before it moves tokens, and skips a transfer of zero.
- **Balance check at funding.** `fund` measures the contract's balance before and after the transfer and fails if the full amount did not arrive.
- **Overflow-safe math.** Shares are computed as `(a / 10000) * b + (a % 10000) * b / 10000`, which cannot overflow, so no stage can become unpayable.
- **Cancellation is the client's alone.** Only the client can call `cancel_deal`, and it always costs the client the fee on stages still within their deadline. The provider cannot trigger it, so the fee cannot be collected without the client's decision. The spec's original stretch idea, a refund the provider declares, was not built: at any rate below 100% it would pay a provider who skips the work.
- **Bounded waits.** Every waiting period and delivery window is between 1 second and 1 year. A zero window would remove the client's veto. A very short one weakens it too, so the deal page flags any wait under one hour.
- **Bounded work per call.** A deal has at most 12 stages. The heaviest call, a client cancellation that pays all three exits on all 12 stages, was run on testnet ([transaction](https://stellar.expert/explorer/testnet/tx/31f6ca848e27ddc264b8f3ef596e596292814762e130ae36f6d13b83566ccb4d)): its 50 events used 10,252 of the 16,384 bytes a transaction may emit, and its simulation reserved about 3% of the instruction limit. Test `cancel_settles_a_deal_with_the_most_stages` checks the same call's amounts.
- **Offers do not expire.** A settlement offer stays open until it is accepted, replaced, or the stage settles, so its maker withdraws it by making a new offer. Test `standing_offer_survives_stage_changes_until_replaced`.
- **Distinct roles.** The client cannot be the provider, the payout address or the agent, and the resolver cannot hold any other role. No exit is the contract itself. So refunds and provider payments never land in the same account, and the resolver can never pay itself.

## Out of scope

- **Wallet and device security.** A stolen key acts as its owner within that role's limits above.
- **Token risk.** The deployed demo uses native testnet XLM. A deal in another token carries that token's own risks, such as an issuer freezing it or clawing it back from the contract. The contract holds one balance per token for all deals in it, so a clawback would leave later payments in that token short.
- **Receivers that cannot hold the token.** A payment fails if its receiver cannot hold the token, and the call that makes it fails with it, so the money stays in the contract. With native XLM this happens when the receiver has no account and the payment is under 1 XLM; anyone can fix it by creating the account. With an issued asset it happens when the receiver has no trustline, which only the receiver can add.
- **Network availability.** If Stellar testnet or its public RPC is down, nobody can act until it returns. Deadlines keep running.
- **Audit.** No third party has reviewed the code.
