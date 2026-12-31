# Locked Route

Locked Route is a digital safe for deposits you pay to someone you have never met, such as a freelancer, a host or an overseas seller. The money can only be paid to the people named in the deal or refunded to you, so a message saying "our payment details have changed" cannot redirect it.

In technical terms, it is an escrow for cross-border service deposits on Stellar that assumes someone in the deal will be impersonated: the money can only ever leave to addresses named in the deal, and the payout address changes only if the client confirms it.

- Live site (testnet): https://thecalmbuilder.github.io/locked-route/
- Contract on testnet: [`CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM`](https://stellar.expert/explorer/testnet/contract/CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM)
- Code: release [`v1.0.0`](https://github.com/thecalmbuilder/locked-route/releases/tag/v1.0.0), built reproducibly and attested on GitHub, and published to the Stellar Registry as `unverified/locked-route` 1.0.0. See [Check the deployed code](#check-the-deployed-code).
- A demo release, paid by a stranger's call after the waiting time: [`c887ed41…`](https://stellar.expert/explorer/testnet/tx/c887ed41b49cff117e11515e73bc2f5104395270f5121b5e46a666dafa3e6b2c). Every step of the full demo: [docs/DEMO-RUN.md](docs/DEMO-RUN.md)

## The problem

- The costliest payment scam is the redirected payment: a convincing message says "our payment details have changed." The FBI's [2025 Internet Crime Report](https://www.ic3.gov/AnnualReport/Reports/2025_IC3Report.pdf) counts $3.05 billion in losses to business email compromise.
- AI is making impersonation more convincing. The same report counts over $30 million in business email compromise losses that involved AI, and notes that many victims do not realize the extent AI may be involved.
- AI also makes contract bugs cheaper to find. In [Anthropic's research](https://www.anthropic.com/research/smart-contracts), AI agents produced working exploits for 207 of 405 real, previously hacked smart contracts.
- So a contract that holds deposits should make a redirect impossible, not just detectable, and keep the worst case small even if a bug is found.
- Locked Route is built for work and purchases paid up front between strangers: freelance projects paid per milestone, bookings secured with a deposit, and orders from sellers abroad. Stages can run for months, and a referring agent can take a fixed share of each payment.

## How it works

```mermaid
flowchart LR
  C[Client] -- pays the deposit,<br/>naming the payout address and total --> K[(Locked Route contract<br/>no admin key, no upgrade, no fee)]
  K -- refunds --> C
  K -- provider payments --> P[Payout address]
  K -- fixed share of each payment --> A[Agent]
```

1. **The provider sets the terms.** Payout address, client (or open), optional agent and share (up to 50%), optional resolver, up to 12 stages with amounts, delivery deadlines and a refund rate if the client cancels, and the waiting periods. The terms cannot change after creation, except the payout address through the route change below.
2. **The client pays.** The funding call names the payout address and the total the client expects. If either differs from the deal, the contract rejects it.
3. **Each stage settles by rule.**

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Delivered: provider marks delivered
  Pending --> Approved: client approves early
  Delivered --> Approved: client approves
  Delivered --> Frozen: client freezes, until paid
  Approved --> Frozen: client freezes, until paid
  Approved --> Paid: anyone, after the release delay
  Delivered --> Paid: anyone, after the silence window
  Pending --> Refunded: anyone, after the delivery deadline
  Pending --> Split: client cancels, at the stage's refund rate
  Frozen --> Split: resolver, or a split both sides accept
  Frozen --> Refunded: provider refunds
  Paid --> [*]
  Refunded --> [*]
  Split --> [*]
```

A split can also settle any stage that is not final, when one side offers it and the other accepts the same numbers. An offer stays open until it is accepted, replaced by a new offer, or the stage settles. The provider can refund any stage that is not final.

**Freezing.** The client can freeze a delivered or approved stage until it is paid, also after its waiting time has ended, so a provider who is owed a due stage should release it promptly. A frozen stage ends in a split both sides accept, a split by the resolver, or a refund from the provider. Without a resolver there is no time limit: the money stays in the contract until the two sides agree or the provider refunds it.

**Client cancellation.** The client may end the deal at any time. Each stage the provider has not yet delivered goes back to the client at the rate fixed for it at creation, and the provider side keeps the rest as a cancellation fee. A stage past its delivery deadline goes back in full. Delivered, approved and frozen stages are not touched. Only the client can cancel, and cancelling always costs the client the fee, so it gives no one a way to take money they are not owed.

**Route change.** The provider proposes a new payout address, the client confirms by naming the same address, then a waiting period fixed in the deal must pass. Either side can cancel until it is applied. After that, anyone can apply it.

## If someone is impersonated

Each row was checked against the contract code. The full analysis is in [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md).

| If this happens | The worst outcome |
|---|---|
| A fake email, call or deepfake says the payment details changed | Nothing. The payout address cannot be changed off-chain |
| The provider's key is stolen | The thief can claim delivery (the client can freeze it), refund the client, or propose a new payout address, which needs the client's confirmation of that exact address and the waiting period. The thief cannot send money anywhere else |
| The client's key is stolen | The thief can approve a release to the real payout address, freeze a stage, or cancel the deal, which settles undelivered stages at their fixed refund rates. The thief cannot pay anyone else. Refunds go to the client's account, which the thief now controls |
| The payout account's own key is stolen | Payments that reach the payout address can be spent by the thief. The contract cannot protect an exit's own wallet |
| The resolver is compromised or impersonated | A frozen stage can be split unfairly between the two real sides. Nothing goes to a third party |
| The website is tampered with | The client's funding call names the payout address and total. If they do not match the deal, the contract rejects the payment. The signature does not cover the other terms, such as the waiting periods, refund rates and resolver, so a tampered page could misstate those. They cannot change after creation and can be checked on any block explorer |
| A bug is found in the contract | Not ruled out. The contract is tested, not audited. It is small, has no admin key and no upgrade path, and the exits rule is tested with randomized call sequences |

## What the tests prove

[`test/properties.rs`](contracts/locked_route/src/test/properties.rs) runs random sequences of up to 79 calls from random actors over two funded deals, including two attacker accounts that hold no role, with random time jumps. Each call carries only the acting account's signature. It checks the invariants after every step. CI runs 3,000 cases.

| # | Invariant | Test |
|---|---|---|
| I1 | **Exits.** Every transfer out of the contract goes to that deal's client, current payout or agent address. No other address ever receives funds | [properties.rs, I1 check](contracts/locked_route/src/test/properties.rs#L441) |
| I2 | **Conservation.** For each deal: paid out + refunded + still held = funded. Each stage is paid out once | [properties.rs, I2 check](contracts/locked_route/src/test/properties.rs#L421) |
| I3 | **Solvency.** The contract's balance is never less than the sum still held across all deals. The test asserts exact equality | [properties.rs, I3 check](contracts/locked_route/src/test/properties.rs#L438) |
| I4 | **Route.** The payout address changes only after a provider proposal, a client confirmation naming the same address and the full waiting period, with no cancellation in between | [properties.rs, I4 model](contracts/locked_route/src/test/properties.rs#L351) |
| I5 | **Timing.** Without a split, a cancellation or a resolver decision, the provider is never paid before the release delay or silence window has passed, and a stranger never refunds before the delivery deadline. A client cancellation charges no fee on a stage whose delivery deadline has passed | [properties.rs, I5 checks](contracts/locked_route/src/test/properties.rs#L262) and the boundary tests in [unit.rs](contracts/locked_route/src/test/unit.rs) |
| I6 | **Authority.** Each function succeeds only for its role | [authority.rs](contracts/locked_route/src/test/authority.rs) calls every signed function with every wrong signer |

Mutation checks confirmed the property test fails when the contract is broken: sending the agent's share to the provider failed the conservation check, and charging the refund rate as the cancellation fee failed the cancellation check. [`cancel.rs`](contracts/locked_route/src/test/cancel.rs) covers client cancellation, [`scenarios.rs`](contracts/locked_route/src/test/scenarios.rs) mirrors the demo stories, and [`unit.rs`](contracts/locked_route/src/test/unit.rs) covers every function's success case, failure cases and both sides of each time boundary.

## How to run

Prerequisites:

| Tool | Version | Needed for |
|---|---|---|
| Rust | 1.100.1, installed automatically from `rust-toolchain.toml` by rustup | Contract and tests |
| [Stellar CLI](https://developers.stellar.org/docs/tools/cli) | 30.0.1 | Demo and deploy |
| Bash | Any; on Windows use Git Bash | Demo and deploy scripts |
| Node.js | 22.12 or later | Website |

No environment variables or secrets are needed. The scripts create their own testnet accounts and fund them with Friendbot.

```
# Contract tests: 62 tests, about five minutes on a first run in debug mode
# (cargo test --release runs them in about a minute after its own build)
cargo test

# The six stories on testnet, about five minutes. Writes docs/DEMO-RUN.md
scripts/demo.sh

# Website at http://localhost:5173, using the contract in deployments/testnet.json
cd web
npm ci
npm run dev
```

`scripts/demo.sh --fresh` deploys a new copy of the contract for that run only. `scripts/deploy.sh` builds and deploys a new copy and rewrites `deployments/testnet.json`.

Website checks, from `web/`: `npm test` (unit tests), `npm run lint`, `npm run build`, and `npm run test:testnet`, which creates, funds and releases a real deal on testnet through the site's own code in about a minute.

To act on a deal in the browser you need a Stellar wallet set to testnet, such as Varial (formerly Freighter). Reading a deal needs no wallet. [AGENTS.md](AGENTS.md) lists every command with its expected output.

### Check the deployed code

The contract on testnet is the build of tag `v1.0.0`. Its wasm hash is `8d5a74673fdf4079756d7ecff580b894c265839a9bd569a0199152832183df23`. Three independent ways to confirm it:

The quickest: open the contract in [Stellar Lab](https://lab.stellar.org/r/testnet/contract/CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM). It shows **Verified Build**: the deployed wasm matches a GitHub Actions build attestation from this repository (SEP-55). That confirms where the code came from, not that it is safe.

1. **GitHub attestation (SEP-55).** Download the deployed wasm and check the build provenance GitHub signed for it:
   ```
   stellar contract fetch --id CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM --network testnet --out-file deployed.wasm
   gh attestation verify deployed.wasm --repo thecalmbuilder/locked-route
   ```
   It names the workflow `release.yml` at `refs/tags/v1.0.0`, commit `7d1f72a`.
2. **Rebuild it yourself (SEP-58).** With Docker on Linux, macOS or WSL, `scripts/verify-build.sh` downloads the deployed wasm, rebuilds the tag in the pinned image `docker.io/stellar/stellar-cli:30.0.1` and prints `MATCH` when the hashes agree. The wasm's own meta records the image digest and build flags (`stellar contract info meta --wasm deployed.wasm`).
3. **Stellar Registry.** `stellar registry fetch-hash unverified/locked-route --network testnet` returns the same hash, and `stellar registry fetch-contract-id unverified/locked-route --network testnet` returns the contract ID (needs `cargo install --locked stellar-registry-cli`).

How a release is made: [docs/RELEASE.md](docs/RELEASE.md).

## Honest scope

| Real and working on testnet | Not built, not verified, or not real |
|---|---|
| The contract, deployed to testnet with no admin key | No audit. The contract is tested, not reviewed by a third party |
| Fixed exits, route change, delayed release with a veto, silence rules, agent split, resolver split | Not deployed to mainnet. No real money has ever been held |
| Unit, authority, scenario and property tests; CI runs 3,000 property cases | No fuzz target with Stellar's fuzzing guide |
| `scripts/demo.sh` runs six stories, including blocked attacks, and records every transaction | The demo uses native testnet XLM. Other tokens work through the same interface but were not tested on testnet |
| The website. Tested in a browser with Varial on testnet: create a deal, pay, deliver, approve, release, freeze and a resolver split | The website's payout-change screens were not tested in a browser. The route change itself is covered by contract tests and demo story 2 |
| | The site keeps no data of its own. Stage names travel in the deal link, not on chain |
| A public page per deal showing what is held, where it can go and each stage's state | The public RPC keeps about seven days of events. A GitHub Action saves the contract's events once a day to the `history` branch, and the deal page reads both. The archive holds every event since the contract went live on Dec 18, 2026. If the Action misses more than seven days, the page says the history may be incomplete |
| | No fiat on-ramp or off-ramp, no KYC, no identity checks on the parties |
| A reproducible release build in a pinned Docker image, a GitHub build attestation (SEP-55), and a Stellar Registry entry | The Registry entry is in the open `unverified/` channel, which needs no approval |
| | Passkey sign-in (stretch S2) is not built |

## How it differs from Pacta and Trustless Work

Checked December 18, 2026, against the [Pacta README](https://github.com/codekaya/pacta) and the [Trustless Work docs](https://docs.trustlesswork.com/trustless-work/api-rest/introduction).

| | Locked Route | Pacta | Trustless Work |
|---|---|---|---|
| What it is | One contract for staged service deposits | Health-tourism deposits: a Trustless Work escrow plus an on-chain refund policy | General escrow infrastructure with an API, roles, milestones, approvals and dispute resolution |
| Who holds the funds | The Locked Route contract | A Trustless Work escrow | Its escrow contracts |
| Who signs payouts | Nobody special. Time rules let anyone trigger a release or refund once due | A Pacta key releases and resolves. Its README says this makes a deviation "provable, not impossible" | The roles the platform configures, including a dispute resolver |
| Time triggers | Release after silence, refund after a missed deadline, open to anyone | Refund tiers by date, computed by the policy contract and paid by Pacta | None, according to Pacta's README |
| Fee | None | Trustless Work's fee applies | 0.3% protocol fee on mainnet |
| Beyond the escrow | Nothing | USDC to Turkish lira through a SEP-6 anchor, clinic check-in, refund tiers | Hosted API, dashboard, many platforms |

Pacta and Trustless Work cover things Locked Route does not, such as fiat payouts through an anchor and a hosted API. Locked Route's narrower aim is that no key, including the operator's, can send a deposit anywhere the deal did not name.

## Limitations and next steps

- **Audit.** An independent review comes before any mainnet use.
- **Exit wallets.** The contract pays the right addresses but cannot protect their wallets. Passkey smart accounts (stretch S2) would make the client and provider keys harder to steal.
- **Stablecoins.** Run the demo with testnet USDC, the asset real deposits would use.
- **Notifications.** The parties learn about a proposed route change only by visiting the deal page. An email or chat alert would shorten the time to cancel a malicious proposal.
- **History.** The event archive depends on GitHub Actions running at least once a week. An indexer service would remove that dependency and add search.

## License

MIT. See [LICENSE](LICENSE).
