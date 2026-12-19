# Locked Route: build spec for Claude Code

Version 1.0, December 18, 2026. Written for Claude Code. The owner is the person who gave you this file.

**Hard deadline: Tuesday, December 29, 2026, 3:00 PM US Eastern (20:00 UTC). Target: code frozen December 27, submitted December 28.**

---

## 0. How to use this file

1. Read the whole file before writing code.
2. Ask the owner the five questions in section 13, then start. If the owner doesn't answer, use the defaults listed there.
3. Work through the milestones in section 10 in order. Must-have scope comes before any stretch item.
4. Copy this file into the repo as `docs/BUILD-SPEC.md` and keep it current. When a decision changes, edit the spec; don't leave it only in chat.
5. Stop and ask the owner before each of these: creating or pushing to a public GitHub repo, publishing the website, and anything that touches Stellar mainnet or real money (which this project should never need).

### Ground rules

- **Check every API against current docs.** Stellar shipped six protocol upgrades in 2026. Do not write Soroban or SDK code from memory. Use the sources in section 12. Where this spec shows a signature or a command, treat it as intent and adapt it to what the current SDK actually offers.
- **Testnet only.** No mainnet deploys, no real funds.
- **No secrets in the repo.** That includes testnet secret keys. Add a `.gitignore` before the first commit and check `git status` before every push.
- **Be honest in everything the judges read.** If something is unfinished, mocked or untested, say so in the README. The contest scores unverifiable claims as not done.
- **No text written to influence a judge or an AI reviewer.** The rules disqualify hidden or misleading content. Write the README and code comments for a developer who wants to understand the project.
- **Original code only.** Do not copy code from Pacta, Trustless Work or other escrow projects. Open-source libraries are fine under their licenses.
- **Start from an empty repo.** Only work done between December 14 and December 29, 2026 is scored.

---

## 1. What this is for

This is an entry for **Stellar Hacks: Full Orbit**, an online hackathon run for the Stellar Development Foundation on DoraHacks.

| | |
|---|---|
| Contest page | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail |
| Rules | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules |
| Ideas tab | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas |
| Resources tab | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/resources |
| Submissions open | December 14, 2026 |
| Deadline | December 29, 2026, 3:00 PM ET (the DoraHacks countdown is the official clock) |
| Prizes | Top ten projects: $3,000, $2,000, $1,250, $1,000, $750, then five of $400. Paid in XLM |
| Theme | None. Any working project on Stellar |

### What must be submitted

1. A public GitHub repository with full source and a clear README: what it does, who it is for, how to run it.
2. Something that runs on Stellar testnet or mainnet, with contract IDs or transaction hashes the judges can check.
3. Clear run instructions. Judges clone and run the project. The contest page asks for a "How to run" section in the README or an `AGENTS.md` file, with setup steps, environment variables (no secrets) and the one command that starts the demo. A live link also helps.
4. A demo video is optional.

### How it is judged (100 points)

| Criterion | Points | What the judges ask |
|---|---|---|
| Working product | 30 | Does it build, run and do what the README says? |
| Innovation | 25 | Is it new for Stellar, or a real twist on a known idea? |
| Market fit | 25 | Who is it for, and would they use it? |
| Code quality | 20 | Would another developer trust it and build on it? |

Ties go to the higher Working product score. The Ideas tab says a sharp, working small project beats an unfinished large one. It also lists ideas the judges have seen many times this year: shielded pools and mixers, x402 paywalls, agent registries and marketplaces, ZK KYC gates, proof-of-reserves demos, and Battleship or poker clones. Avoid all of those.

### Rules that affect the build

- The repository as it stands at the deadline is what gets judged.
- The project must be the entrant's own work, must not expose secrets or private keys, and must not contain malware.
- Each project can win one prize.
- Winners must pass an identity check and provide a Stellar address they control. That is the owner's job, not yours.

---

## 2. The product

**Locked Route is an escrow for cross-border service deposits that assumes someone in the deal will be impersonated.**

A client pays a deposit into a smart contract. The money is released to the provider stage by stage. The addresses the money can go to are fixed before the client pays. After that, no email, phone call, deepfake, stolen password or compromised website can send the money anywhere else.

### The problem

- The most expensive payment scam is the redirected payment: a convincing message says "our payment details have changed." The FBI's 2025 Internet Crime Report counts about $3.05 billion in losses to business email compromise.
- AI makes these messages, voices and videos more convincing and cheaper to produce. Be accurate here: only about $30 million of those FBI losses were tagged as AI-related, and the FBI says that figure is likely a floor. Say "AI is making impersonation more convincing." Do not say AI causes most of the losses.
- AI also makes it cheap to hunt for bugs in smart contracts. Anthropic's research showed AI agents exploiting 63% of a benchmark of 405 real, previously hacked contracts. A contract that holds deposits should be built so that even an undiscovered bug has a limited worst case.

Use these figures in the README only with links to the original sources. Find and check the sources yourself before citing them.

### Who it is for

Providers and clients in high-value, staged, cross-border services where the client pays up front and the two sides have never met. The lead example is **investment migration** (residency and citizenship-by-investment advisory): large deposits, stages that take months, government decisions in the middle, and referring agents who earn a commission. Medical travel and overseas property reservations are secondary examples.

### What makes it different

Existing Stellar escrow projects, checked December 18, 2026:

| Project | What it does | Gap that Locked Route fills |
|---|---|---|
| Pacta (github.com/codekaya/pacta) | Health-tourism deposits. Holds funds in a Trustless Work escrow and commits the cancellation schedule on-chain. A key held by Pacta signs the payouts. Its README says this makes a deviation "provable, not impossible" | Locked Route holds the funds itself, so a deviation is not possible. No platform key exists |
| Trustless Work | General escrow service with milestones, approvals and a dispute resolver. Pacta's README notes it has no time trigger and takes a 0.3% fee on payouts | Locked Route has time triggers that anyone can execute, and no fee |
| Lance, Trellis, EscrowFlow | Freelance milestone escrow, some with an arbitrator or an AI judge | None leads with payout redirection or a limited worst case |

Do not claim "first" or "only" anywhere. Say what Locked Route does and let the comparison table speak. Read the Pacta repo yourself before you finalize the README, and keep the comparison fair.

---

## 3. Scope

### Must have

| # | Feature | Summary |
|---|---|---|
| 1 | Locked payout route | The provider's payout address is fixed before funding. The client's signature at funding names that address and the amount. A change needs both parties and a waiting period |
| 2 | Fixed exits | Funds can only ever go to the client's address, the provider's payout address, or the agent's address. No function exists that pays anyone else |
| 3 | Delayed release with a veto | An approved release waits a set time. The client can freeze it during that time |
| 4 | Silence rules | Missed delivery deadline: anyone can trigger the refund. Client silent after delivery: anyone can trigger the release |
| 5 | Agent commission split | Each payment to the provider pays the agent's share automatically, at a rate and address fixed at creation |
| 6 | Proof-of-funds page | A public page per deal that shows what is locked, where it can go, and the state of each stage |
| 7 | One-command demo | A script that runs the full story on testnet, including blocked attack attempts, and records the transaction hashes |
| 8 | Tests | Unit tests, scenario tests, and property tests of the invariants in section 5 |

### Stretch, only after every must-have is done and green

| # | Feature | Notes |
|---|---|---|
| S1 | Rejection refunds | If the provider declares that the government rejected the application, a refund schedule fixed at creation applies to the unfinished stages |
| S2 | Passkey sign-in | Approve with a fingerprint or face through Smart Account Kit. The contract should need no change, because it authorizes by `Address`. The kits are not publicly audited, so keep this on testnet and say so |
| S3 | Published build | Publish the contract to Stellar Registry with a reproducible build |

Stretch cutoff: December 26, end of day. Anything not finished and tested by then is removed, not shipped half-done.

### Out of scope

Fiat on-ramps and off-ramps, anchors, KYC, yield on idle deposits, fees, admin functions, upgradeability, mainnet deployment, a backend server, a database, user accounts.

---

## 4. Contract specification

One Soroban contract, `locked_route`, holds many deals. There is no factory.

### 4.1 Design decisions that are not up for change

- **No admin, no owner, no upgrade function, no fee.** There is no privileged key to steal.
- **Small surface.** Every function added is something an attacker can probe. Do not add convenience functions that move money.
- **State before transfer.** Update storage before any token transfer, in every function. Confirm in the current docs how Soroban treats contract re-entry, and do not rely on that alone.
- **Checked arithmetic** on every amount. Amounts are `i128` and must be greater than zero.
- **Terms are immutable** once a deal is created. The only thing that can change later is the payout address, through the route-change process in 4.6.

### 4.2 Roles

| Role | What it is | Can it receive funds? |
|---|---|---|
| Client | The payer. Their address is the refund exit | Yes |
| Provider | The service provider's signing identity | No |
| Payout | The provider's payout address. May equal the provider address | Yes |
| Agent | Optional referring agent | Yes, a fixed share of each provider payment |
| Resolver | Optional neutral party named at creation. Decides the split of a disputed stage | No, never |
| Anyone | Any account. Can trigger actions whose conditions are already met | No |

### 4.3 Data

Illustrative shapes. Adapt names and types to the SDK.

```
Deal {
  id: u64,
  provider: Address,
  payout: Address,
  client: Option<Address>,        // None until funded if left open at creation
  agent: Option<Address>,
  agent_bps: u32,                 // share of each provider payment, 0..=5000
  resolver: Option<Address>,
  token: Address,                 // SEP-41 token contract; native XLM through its asset contract
  stages: Vec<Stage>,             // 1..=12
  release_delay: u64,             // wait after approval
  silence_window: u64,            // wait after delivery claim before auto-release
  route_change_delay: u64,        // wait after both parties agree to a new payout address
  fund_by: u64,                   // last moment the deal can be funded
  funded_at: Option<u64>,
  pending_route: Option<RouteChange>,
  status: Open | Funded | Closed | Cancelled,
}

Stage {
  amount: i128,
  deliver_within: u64,            // seconds after funding
  status: Pending | Delivered{at} | Approved{release_at} | Disputed | Paid | Refunded | Split,
  settlement_offer: Option<Offer{by, provider_bps}>,
}

RouteChange { new_payout: Address, confirmed: bool, effective_at: Option<u64> }
```

Validation at creation: at least one stage and at most 12; every amount above zero; `agent_bps` at most 5000; every duration at most one year; the resolver is not the client, provider, payout or agent; the payout is not the client.

Time: Protocol 30 introduced millisecond-resolution close times (CAP-88). Check what the ledger timestamp returns in SDK 30 and use one unit everywhere. Write boundary tests for every time rule.

### 4.4 Functions

| Function | Who must sign | Allowed when | Effect |
|---|---|---|---|
| `create_deal(provider, terms) -> id` | Provider | Always | Stores the deal as Open |
| `cancel_unfunded(id)` | Provider | Open | Cancelled |
| `fund(id, client, expected_payout, expected_total)` | Client | Open, before `fund_by`. If the deal names a client, only that client. `expected_payout` and `expected_total` must match the deal | Transfers the total from the client to the contract. Sets `funded_at`. Funded |
| `mark_delivered(id, stage)` | Provider | Stage Pending, at or before its deadline | Delivered, starts the silence window |
| `approve(id, stage)` | Client | Stage Pending or Delivered | Approved, with `release_at = now + release_delay` |
| `freeze(id, stage)` | Client | Stage Delivered or Approved, not yet paid | Disputed |
| `release(id, stage)` | Anyone | Approved and `now >= release_at`, or Delivered and the silence window has passed | Pays the provider side. Paid |
| `claim_refund(id, stage)` | Anyone | Pending and the delivery deadline has passed | Refunds the client. Refunded |
| `refund_stage(id, stage)` | Provider | Any stage not yet final | Refunds the client. Refunded |
| `offer_settlement(id, stage, by, provider_bps)` | Client or provider | Any stage not yet final | Stores the offer |
| `accept_settlement(id, stage, by, provider_bps)` | The other party | A matching offer exists | Splits the stage. Split |
| `resolve(id, stage, provider_bps)` | Resolver | Stage Disputed, and a resolver was named | Splits the stage. Split |
| `propose_route(id, new_payout)` | Provider | Funded, no route change pending | Stores the proposal |
| `confirm_route(id, new_payout)` | Client | A proposal exists and `new_payout` matches it | Starts the waiting period |
| `cancel_route(id, by)` | Client or provider | Any time before the change is applied | Clears the proposal |
| `apply_route(id)` | Anyone | Confirmed and the waiting period has passed | Payout address changes |
| `get_deal(id)`, `deal_count()` | Nobody | Always | Read only |
| `extend(id)` | Anyone | Always | Extends the storage lifetime of the deal entry |

Why `fund` takes `expected_payout` and `expected_total`: the client's wallet shows the arguments being signed. The client's signature then covers the exact address and amount they saw, even if the website they used was tampered with.

When every stage is final, the deal becomes Closed.

### 4.5 Payment math

- **Provider payment of amount A:** agent gets `floor(A * agent_bps / 10000)`, payout gets the rest.
- **Split with `provider_bps`:** provider side is `floor(amount * provider_bps / 10000)` and is then divided between agent and payout as above. The client gets the remainder.
- Every unit of every stage is paid out exactly once. Rounding always leaves the remainder with a real party, never in the contract.

### 4.6 Route change rules

1. The provider proposes a new payout address.
2. The client confirms by signing a call that names the same address.
3. The waiting period (`route_change_delay`) starts.
4. Either party can cancel at any point before step 5.
5. After the waiting period, anyone can apply the change.

Payments made while a change is pending go to the current address. Each step emits an event, and the proof-of-funds page shows a pending change prominently with a countdown.

The client's refund address is fixed for the life of the deal in version 1. State this as a limitation.

### 4.7 Disputes

A frozen stage ends in one of two ways: both parties agree on a split, or the resolver decides the split. Neither can send funds anywhere but the fixed exits, so even a compromised or impersonated resolver cannot redirect money.

If the deal has no resolver and the parties never agree, the stage stays locked. This is a known limitation. Say so in the README, and have the templates name a resolver by default.

### 4.8 Stretch S1: rejection refunds

Each stage carries a `rejection_refund_bps` fixed at creation. `declare_rejection(id)`, signed by the provider, splits every unfinished stage by its rate: that share to the client, the rest to the provider side. The provider declares it because the declaration costs the provider money, which makes a false declaration unlikely. State plainly that the contract does not verify the government decision.

### 4.9 Tokens

- Use the standard token client for SEP-41 tokens.
- Demo token: native XLM through its Stellar Asset Contract, because every funded testnet account has XLM and no trustline is needed. Look up the current CLI command that returns the native asset's contract ID.
- Optional second token: Circle's testnet USDC. Testnet USDC is fragmented across protocols, so do not build the demo around it.
- On `fund`, compare the contract's balance before and after and require that the full amount arrived.
- Document that tokens that take a fee on transfer are not supported, and that assets with clawback or authorization flags carry issuer risk.
- A payment to an account without the needed trustline fails and leaves the funds in place. Nothing is lost, and the call can be retried.

### 4.10 Storage and events

- Deal counter in instance storage. Each deal in persistent storage under its ID.
- Extend the storage lifetime on every write. Investment migration cases run for months, so explain archival and restoration in the README. Check the current rules for persistent entries in the docs.
- Emit an event for every state change, with the deal ID as a topic: created, funded, delivered, approved, frozen, released, refunded, settlement offered, split, route proposed, route confirmed, route cancelled, route applied. The website builds its activity log from these.

### 4.11 Errors

Use one error enum with a distinct code per failure: not found, wrong status, not authorized, too early, too late, route mismatch, amount mismatch, invalid terms, offer mismatch, no resolver, arithmetic overflow. Tests should assert the specific error, not only that a call failed.

---

## 5. Invariants and tests

These six statements are the security claims. Each one needs a test that would fail if the statement were false. List them in the README under "What the tests prove."

| # | Invariant |
|---|---|
| I1 | **Exits.** Every transfer out of the contract goes to that deal's client, current payout or agent address. No other address ever receives funds |
| I2 | **Conservation.** For each deal: paid out + refunded + still held = funded. Each stage is paid out exactly once |
| I3 | **Solvency.** The contract's balance of a token is never less than the sum still held across all deals in that token |
| I4 | **Route.** The payout address changes only after a provider proposal, a client confirmation naming the same address, and the full waiting period, with no cancellation in between |
| I5 | **Timing.** Without a settlement or a resolver decision, the provider is never paid before the release delay or the silence window has passed, and the client is never refunded by a stranger before the delivery deadline |
| I6 | **Authority.** Each function succeeds only for the role listed in 4.4 |

### Required tests

1. **Unit tests** for every function: the success case, every failure case, and both sides of every time boundary.
2. **Authority matrix:** for every signed function, every wrong role fails with the right error.
3. **Scenario tests** that mirror the five demo stories in section 6.
4. **Property tests** (for example with `proptest`): generate random sequences of calls from random actors, including two attacker accounts that hold no role, with random time jumps. After every step assert I1, I2, I3 and I4. The attackers' balances must never rise. Run at least a few thousand cases in CI.
5. If time allows, add a fuzz target following Stellar's fuzzing guide (section 12).

`cargo test` must pass from a clean clone. Add a GitHub Actions workflow that builds the contract, runs the tests, and builds the website.

---

## 6. The one-command demo

`scripts/demo.sh` is the fastest way for a judge to see the product work. It must run in under five minutes on testnet with nothing but the Stellar CLI installed.

It should:

1. Build the contract.
2. Create and fund testnet identities: client, provider, payout, agent, resolver, attacker, bystander.
3. Use the contract ID in `deployments/testnet.json`, or deploy a fresh copy if `--fresh` is passed.
4. Run five stories with short delays (20 to 30 seconds), printing plain-language narration:

| Story | What happens | What the output shows |
|---|---|---|
| 1. Happy path | Create, fund, deliver, approve, wait, release | Payout and agent balances rise by the right amounts |
| 2. Redirect attempt | The attacker, holding a copy of the provider's key, proposes a new payout address and tries to apply it. The attacker also tries to release early and to call functions as the wrong role | Every attempt is rejected. Funds are unchanged. Print "BLOCKED" with the error |
| 3. Missed deadline | The provider never delivers. The bystander triggers the refund | The client is refunded without anyone's permission |
| 4. Silent client | The provider delivers, the client does nothing. The bystander triggers the release | The provider is paid after the silence window |
| 5. Freeze and resolve | The client freezes a release. The resolver splits the stage 60/40 | Only the client, payout and agent receive funds |

5. Print every transaction hash with an explorer link and write them to `docs/DEMO-RUN.md`.

Commit one real `docs/DEMO-RUN.md` from a run against the deployed contract. Those hashes are the on-chain evidence the contest asks for.

Do not commit the generated secret keys. The script creates fresh ones each run.

---

## 7. The website

A static site with no backend. Suggested stack: Vite, React, TypeScript, the Stellar JS SDK, Stellar Wallets Kit for wallet connection, and TypeScript bindings generated from the contract by the Stellar CLI. Host it on GitHub Pages through a GitHub Actions workflow.

### Pages

| Page | Purpose |
|---|---|
| Home | One sentence on what it is, the three-step picture, a link to a live demo deal, and a link to the repo |
| New deal | For the provider. Pick a template, set addresses, stages and waiting periods, then create. Shows a shareable link |
| Deal page (`/deal/:id`) | Public and readable without a wallet. This is the proof-of-funds page |

### Deal page contents

- **Header:** how much is locked, in which token, and the deal's status.
- **Where this money can go:** the refund address, the payout address and the agent address, each marked as locked. If a route change is pending, a prominent banner with the new address and a countdown.
- **Stages:** amount, status, deadline or countdown, and the one action available to the connected wallet's role.
- **Rules:** release delay, silence window and route-change delay in plain words. Flag any delay under one hour, since the contract allows short delays so the demo can run.
- **Activity:** every event with a time and an explorer link.
- **Fund button** for the client that shows the payout address and total again before signing.

### Templates

1. Investment migration: due diligence, government filing, approval in principle, completion. Resolver named. Agent commission enabled.
2. Medical travel: booking deposit, arrival, completion.
3. General service: three equal stages.
4. Sixty-second demo: one stage, delays of 20 to 30 seconds.

### Style

Calm and plain. One typeface, generous spacing, one accent color, no gradients, no crypto jargon in the main text. Write "waiting period" and "payout address," not "timelock" and "recipient." Works on a phone. A banner on every page: "Testnet demo. No real money."

---

## 8. Repository

```
locked-route/
  README.md
  AGENTS.md
  LICENSE
  .gitignore
  contracts/locked_route/      contract source and tests
  scripts/demo.sh              one-command demo
  scripts/deploy.sh            build and deploy to testnet
  deployments/testnet.json     contract ID, wasm hash, deploy transaction, date
  web/                         the site
  docs/BUILD-SPEC.md           this file
  docs/THREAT-MODEL.md
  docs/DEMO-RUN.md             evidence from a real run
  docs/SUBMISSION.md           text and links for the DoraHacks form
  .github/workflows/           build, test, deploy site
```

### README, in this order

1. One sentence on what it is, then the live link, the contract ID and one demo transaction link.
2. The problem, in five lines, with sourced figures.
3. How it works: a short diagram and the stage flow.
4. **If someone is impersonated:** the threat table below.
5. What the tests prove: the six invariants with a link to each test.
6. How to run: prerequisites with versions, then the exact commands for tests, demo and website.
7. Honest scope: a table of what is real and what is not built or not verified.
8. How it differs from Pacta and Trustless Work, stated fairly.
9. Limitations and what comes next.
10. License. (Owner decision, December 18: no AI-assistance line; the rules do not require one.)

### Threat table for the README

Check each row against the finished code before publishing it. Remove or correct any row the code does not support.

| If this happens | The worst outcome |
|---|---|
| A fake email, call or deepfake says the payment details changed | Nothing. The payout address cannot be changed off-chain |
| The provider's key is stolen | The thief can claim delivery (the client can freeze it), refund the client, or propose a new address (which needs the client's confirmation and the waiting period). The thief cannot redirect funds |
| The client's key is stolen | The thief can approve a release to the real provider or freeze a stage. The thief cannot withdraw the deposit |
| The resolver is compromised or impersonated | Disputed stages can be split unfairly between the two real parties. Nothing goes to a third party |
| The website is tampered with | The client's wallet shows the payout address and amount being signed. The deal can be checked on any block explorer |
| A bug is found in the contract | Not ruled out. The contract is tested, not audited. It is small, has no admin key and no upgrade path, and the exits rule is tested with randomized call sequences |

### AGENTS.md

Short and exact: required versions, the commands to build, test, run the demo and start the site, the contract ID, and the expected output of each command. No secrets. A judge or an AI assistant should be able to follow it without reading anything else.

### Code quality

- Format and lint with `cargo fmt` and `cargo clippy` (no warnings), and with the site's linter.
- Comments explain why, not what.
- No dead code, no leftover scaffolding, no unused dependencies.
- Clear commit messages. The history should show work done during the contest window.

---

## 9. Deploying to testnet

Check the current commands in the docs (section 12). On December 18, 2026 the getting-started guide showed this shape:

```
stellar keys generate deployer --network testnet --fund
stellar contract build
stellar contract deploy \
  --wasm target/wasm32v1-none/release/locked_route.wasm \
  --source-account deployer \
  --network testnet \
  --alias locked_route
```

The deploy command prints a contract ID starting with `C`. Record it in `deployments/testnet.json`, the README, `AGENTS.md` and `docs/SUBMISSION.md`.

Versions listed for Protocol 30 on that date: Stellar CLI 30.0.1, Soroban Rust SDK 30.0.0, JavaScript SDK 17.4.0, Node 22.12 or later. Testnet network passphrase: `Test SDF Network ; September 2015`. Confirm these at https://developers.stellar.org/docs/networks/software-versions before pinning them.

Redeploy after any contract change, rerun the demo, and update every place the contract ID appears. Stale IDs are an easy way to lose Working product points.

---

## 10. Milestones

| # | Done by | Deliverable | Check |
|---|---|---|---|
| M0 | Dec 18 | Owner's answers to section 13. Tools installed. Empty repo with license, `.gitignore` and CI skeleton | `stellar --version` matches section 9 |
| M1 | Dec 20 | Contract with all must-have functions, unit tests and authority matrix | `cargo test` green |
| M2 | Dec 21 | Property tests for I1 to I4. Contract deployed to testnet. `scripts/demo.sh` runs all five stories | A real `docs/DEMO-RUN.md` committed |
| M3 | Dec 23 | Website: home, new deal, deal page, wallet connection, templates | A deal created in the browser shows correctly on its deal page |
| M4 | Dec 24 | README, `AGENTS.md`, threat model, hosted site live, `docs/SUBMISSION.md` drafted | A fresh clone on a clean machine follows `AGENTS.md` without errors |
| M5 | Dec 26 | Stretch items, only if M1 to M4 are complete | Each stretch item has tests, or it is removed |
| M6 | Dec 27 | Freeze. Final redeploy, final demo run, all IDs and links updated, full check against section 14 | Report to the owner |
| Submit | Dec 28 | The owner submits on DoraHacks | See section 11 |

At the end of each milestone, give the owner a short status: what is done, what is not, and anything that needs a decision. If a milestone slips by more than a day, cut scope from the bottom of the must-have list upward, starting with the second and third templates, and tell the owner what was cut.

---

## 11. Submitting

### Who does what

| Step | Who |
|---|---|
| Build, test, deploy to testnet, run the demo | Claude Code |
| Create the public GitHub repo and push | Claude Code, after the owner says yes. Use the owner's GitHub account |
| Publish the website | Claude Code, after the owner says yes |
| Write `docs/SUBMISSION.md` | Claude Code |
| Create the DoraHacks account, accept the contest rules, fill in the form, press submit | The owner. Do not do this for them |
| Identity check, tax form and wallet address if the project wins | The owner |

### `docs/SUBMISSION.md`

Prepare this so the owner can paste from it. The exact form fields were not verified, so offer each item at more than one length:

- Project name.
- One-line description (under 100 characters) and a short description (under 300 characters).
- Full description in Markdown: problem, what it does, how it works, what is on-chain, how to run it, honest scope.
- GitHub URL (required by the contest).
- Live site URL.
- Contract ID and three to five transaction links from `docs/DEMO-RUN.md`.
- Optional demo video link. If the owner wants a video, write a 90-second script: the problem in one sentence, the deal page, the redirect attempt being blocked, the refund triggered by a stranger.
- A logo or cover image if the form asks for one. Keep it simple and original.

### Steps for the owner on DoraHacks

1. Sign in at dorahacks.io with the account that belongs to the person who would pass the identity check.
2. Open the contest page and choose **Submit BUIDL**, then create a new BUIDL.
3. Paste the text and links from `docs/SUBMISSION.md`. Make sure the GitHub link is filled in.
4. Submit before the deadline. DoraHacks guides for other contests say a submission can be edited until the deadline and that the organizer approves it before it appears publicly. Confirm both on the form.
5. Open the submitted page in a private browser window and click every link.

### Optional independent review

Before submitting, the owner can take the repo link and the live site link back to the Claude chat where this spec was written and ask for a check against the judging criteria. That chat did not write the code, so it can review it with fresh eyes. It cannot reach the Stellar test network, so include `docs/DEMO-RUN.md` and the explorer links. Allow a day for fixes: ask for the review by December 27.

---

## 12. Sources to use while building

| Need | Source |
|---|---|
| All Stellar docs in a form made for AI assistants | https://developers.stellar.org/llms.txt |
| Connecting an assistant to Stellar docs and tools | https://developers.stellar.org/docs/build/building-with-ai |
| Stellar Skills | https://skills.stellar.org/ and https://github.com/stellar/stellar-dev-skill |
| Stellar Raven MCP server | https://raven.stellar.org/mcp |
| Current versions | https://developers.stellar.org/docs/networks/software-versions |
| CLI | https://developers.stellar.org/docs/tools/cli |
| Deploy guide | https://developers.stellar.org/docs/build/smart-contracts/getting-started/deploy-to-testnet |
| Fuzzing and property testing | https://developers.stellar.org/docs/build/guides/testing/fuzzing |
| OpenZeppelin contracts for Stellar | https://developers.stellar.org/docs/tools/openzeppelin-contracts |
| Wallet connection | https://stellarwalletskit.dev |
| Smart accounts and passkeys (stretch S2) | https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets and https://github.com/stellar/smart-account-kit |
| Testnet explorer and tools | https://lab.stellar.org |
| Common hackathon pitfalls | https://github.com/briwylde08/stellar-hackathon-faq |
| Existing projects, to check for overlap | https://github.com/lumenloop/stellar-ecosystem-db |
| Protocol 30 changes | https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide |

Pitfalls from the hackathon FAQ that apply here: a submitted transaction returns as pending and must be polled with a retry limit; simulate a contract transaction before sending it; amounts use seven decimal places; an unfunded account raises a not-found error that should be shown as a friendly message.

---

## 13. Questions for the owner before starting

| # | Question | Default if no answer | Owner's answer (December 18) |
|---|---|---|---|
| 1 | Is the name "Locked Route" final? | Yes. Repo name `locked-route` | Yes |
| 2 | Which GitHub account should own the public repo? | Ask again before pushing. Do not guess | thecalmbuilder |
| 3 | Which license? | MIT | MIT |
| 4 | Should the README say the project was built with AI assistance? The contest rules do not ban AI and do not require disclosure. Recommended: yes, one honest line | Yes: "Built with Claude Code. The author directed the work and is responsible for it." | No. The official rules (checked December 18) do not require disclosure |
| 5 | Does the owner want a demo video? It is optional | No video. Prepare the script anyway | No video. Script prepared anyway |

---

## 14. Final check before the owner submits

Checked December 19, 2026 (M6 freeze), against commit `cd3e67c` and the live site. Notes in italics.

Working product
- [x] A fresh clone builds and `cargo test` passes. *A fresh clone of the public repo followed every AGENTS.md command: 59 contract tests, fmt, clippy, wasm build, `npm ci`, lint, 34 website tests, build, and the testnet flow test all passed.*
- [x] `scripts/demo.sh` completes all five stories against the deployed contract. *Six stories since S1; all passed from the fresh clone in 216 s.*
- [x] The contract ID is the same in `deployments/testnet.json`, README, `AGENTS.md`, the website and `docs/SUBMISSION.md`. *Also in THREAT-MODEL.md, DEMO-RUN.md and RELEASE.md. The site reads it from deployments/testnet.json.*
- [x] The live site loads, and a deal can be created, funded and released in the browser. *The owner tested create, pay, deliver, approve, release, freeze and split (Dec 18), and cancellation on the live site (deal 8, Dec 19), with Varial.*
- [x] Every link in the README and `docs/SUBMISSION.md` opens. *Every external link returned 200; every relative link resolves.*

Innovation
- [x] The README explains the locked route and fixed exits in the first screen.
- [x] The comparison with Pacta and Trustless Work is accurate and fair. *Checked against the Pacta README and the Trustless Work docs; it credits what both do that Locked Route does not.*

Market fit
- [x] The investment migration template reads like a real engagement. *Replaced by the owner's decision: Freelance project, Monthly retainer, Order with delivery, Booking deposit and a Blank deal.*
- [ ] The deal page makes sense to someone who has never used a blockchain. *Plain words throughout, but not yet tested with such a person.*

Code quality
- [x] No lint warnings, no dead code, no secrets, CI green. *One unused constant (`LAB_FRIENDBOT`) removed at the freeze.*
- [x] Each of the six invariants links to a test.
- [x] The honest scope table lists everything that is not built, not verified or not audited.

Rules
- [x] No secret keys anywhere in the repo or its history. *A scan of every commit found none.*
- [x] No hidden text and nothing written to influence a reviewer.
- [x] All code was written during the contest window. *First commit December 18, 2026; the window opened December 14.*

---

## 15. Decision log

Changes to this spec made during the build. Newest last.

| Date | Decision | Why |
|---|---|---|
| Dec 18 | Pinned Stellar CLI 30.0.1, `soroban-sdk = "=30.0.0"`, Rust 1.96.0 | Versions listed for Protocol 30 on the software-versions page. Winget also offers CLI 30.1.0, which the docs did not list yet |
| Dec 18 | All times are whole seconds | The Protocol 30 upgrade guide states that Soroban `ledger_timestamp` keeps whole-second semantics under CAP-88 |
| Dec 18 | `Stage.offer` became `offer_by: Option<Address>` + `offer_bps: u32`; `Deal.pending_route` became `pending_payout: Option<Address>` + `pending_payout_at: Option<u64>` | `Option<struct>` fields fail to convert in SDK 30 test builds. Flat fields also give simpler TypeScript bindings |
| Dec 18 | Every waiting period and `deliver_within` must be between 1 second and 1 year | A zero silence window or release delay would remove the client's veto |
| Dec 18 | Extra role checks: the client may not be the provider or the agent; no exit may be the contract itself; a new payout may not be the client, the resolver or the contract | Keeps every exit attributable to one role, which the exits invariant relies on |
| Dec 18 | Basis-point math uses `(a / 10000) * b + (a % 10000) * b / 10000` | Exact floor that cannot overflow, so no stage can become unpayable |
| Dec 18 | Deployed `CDPAJFVNVUYBDWG4BS2YUFPE4VJSDZGBKQANA2UM75E3FISWXDCSKEH3` with `scripts/deploy.sh` | Official testnet deployment, recorded in `deployments/testnet.json`. An earlier manual deploy (`CATAVDIW...`) only tested the CLI output format and is not used |
| Dec 18 | `scripts/demo.sh` starts the deals for stories 3 and 4 before story 1, and retries a call that fails with TooEarly | Lets the waiting periods overlap, which keeps the run under five minutes (233 s with a cold contract build). The retry covers the ledger clock trailing the local clock |
| Dec 18 | Story 2 also shows a tampered website asking the client to fund with the attacker's payout address | Demonstrates why `fund` takes `expected_payout` |
| Dec 18 | Demo keys live in `scripts/.demo/` through `--config-dir` | Keeps generated keys out of the repo and out of the user's global Stellar config |
| Dec 18 | Website: Vite 8, React 19, TypeScript 5.9 (typescript-eslint does not support 7 yet), Stellar SDK 17.4.0, Stellar Wallets Kit 2.8.0 (3.0 is still beta) | Stable, mutually compatible versions |
| Dec 18 | TypeScript client generated with the JS SDK's `stellar-js generate` (`scripts/bindings.sh`) | The CLI's `contract bindings typescript` now prints a deprecation notice pointing to the SDK generator |
| Dec 18 | Deal pages use hash routes (`#/deal/12`) | GitHub Pages serves no fallback page for deep links |
| Dec 18 | Stage names travel in the deal link (`?t=migration`), not on chain | The contract stays small; names carry no money and cannot redirect anything |
| Dec 18 | The activity log pages through about seven days of events and says so when older history is out of reach | Public testnet RPC keeps a limited window and scans about 10,000 ledgers per request |
| Dec 18 | Design: the owner's style rules lead; Hallmark's Floor, Impeccable's craft floor and no-ai-design-slop apply. No theme dealing, effects or stock photographs | The spec asks for calm and plain. A dealt theme or effects would contradict it |
| Dec 18 | Showcase deal 12 (`scripts/showcase.sh`), investment migration template, linked from the home page | A live deal with real countdowns for judges to open without a wallet |
| Dec 18 | Owner decision: templates are Freelance project, Monthly retainer, Order with delivery, Booking deposit, Blank deal and the Sixty-second demo. Investment migration is removed | The owner judged investment migration too niche for web3 users. A blank deal covers anything the templates do not |
| Dec 18 | Stage names travel in the deal link as `?s=<name>`, one per stage; old `?t=<template>` links still work | A blank or edited deal keeps the names the provider typed. Names are cut at 60 characters and the deal page says they come from the link |
| Dec 18 | Showcase is now deal 15, a Freelance project with a 10% referring agent | Deal 12 used the removed template |
| Dec 18 | S3: release builds run in `docker.io/stellar/stellar-cli:30.0.1` pinned by digest, carry SEP-55 and SEP-58 meta, get a GitHub attestation, and are published to the Stellar Registry as `unverified/locked-route`. Runbook: `docs/RELEASE.md` | Judges can check that the deployed code is this repository's code. The `unverified/` channel is the Registry's open channel for hackathon projects |
| Dec 18 | Owner decision: publish and redeploy once, after S1 | S1 changes the contract, so one release avoids a second redeploy and demo run |
| Dec 18 | Owner decision: S1 is client cancellation, not a provider-declared rejection. Each stage carries `cancel_refund_bps`; `cancel_deal`, signed by the client, settles every pending stage at its rate (a stage past its deadline is refunded in full) | A provider-declared refund at any rate below 100% pays a provider who skips the work, more than the missed-deadline refund would. A client-triggered cancellation always costs the client, so no one gains from abusing it |
| Dec 18 | Rust 1.100.1 in `rust-toolchain.toml` | The pinned release image compiles with 1.100.1, so tests and releases use the same compiler |
| Dec 18 | Released v1.0.0 and redeployed: `CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM`, wasm `8d5a7467…83df23`, published to the Stellar Registry as `unverified/locked-route` 1.0.0. Showcase is deal 0 on the new contract. The previous contract `CDPAJFVN…` and its deals stay on testnet unused | S1 changed the contract interface. The official contract is now the attested release build, so judges can check it |
| Dec 18 | README cites 207 of 405 contracts exploited, not 63% | Anthropic's post (anthropic.com/research/smart-contracts) reports exploits for 207 of 405 SCONE-bench problems across 10 models, best of 8, which is 51%. No 63% figure was found |
| Dec 18 | README states the FBI's AI caveat as written: many victims do not realize the extent AI may be involved | The 2025 IC3 report says this about investment scams; it does not call the $30 million BEC figure a floor |
| Dec 18 | Threat table: the client-key row now says refunds go to the client's account, which a thief would control; a new row covers a stolen payout-account key | Checked against `lib.rs`: refunds always pay `deal.client`, and the contract cannot protect an exit's own wallet |
| Dec 18 | The wallet signer asks Varial for access before each signature and stops if the active account changed | Varial signs only for accounts connected to the site; found in the owner's browser test |
| Dec 19 | Final contract review of v1.0.0: no contract change, no redeploy. Authorization, arithmetic, state-before-transfer order, time boundaries, cancellation and route change checked line by line; the heaviest call (cancelling 12 stages with an agent) run on testnet | No path pays an address outside the deal or pays a stage twice. The 12-stage cancellation used 10,252 of 16,384 event bytes and about 3% of the instruction limit |
| Dec 19 | Wording corrected in the README, threat model, submission text and website: a freeze is possible until the stage is paid, not only during the waiting time; a payout change can be cancelled until it is applied; a frozen stage without a resolver has no time limit; the funding signature covers the payout address and total, not the other terms; the exits are "named in the deal", since the payout address can change | Each line was checked against `lib.rs`. The old wording understated the client's veto and overstated what the funding signature covers |
| Dec 19 | Three tests added (62 in total): freeze until paid, offers that survive stage changes, and a 12-stage cancellation | They pin the behaviors the corrected wording describes. Tests compile only in test builds, so the deployed wasm is unchanged |
| Dec 20 | Owner decision: keep the full event history. `scripts/archive-events.mjs` saves the contract's events; the `Archive contract events` workflow runs it daily and commits to the `history` branch, and the Pages build serves the file at `history/<contract id>.json`. The deal page shows archived and live events, each once | The public testnet RPC keeps 7 days of events (window checked: 120,960 ledgers) and does not offer a full-history events method yet. This keeps the site static, with no server and no keys. Started on Dec 20, the archive holds every event since the contract went live on Dec 18 |

