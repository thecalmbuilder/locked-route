# DoraHacks submission text

Text and links to paste into the DoraHacks form. The form fields were not checked in advance, so most items come in more than one length. Every link here must be opened once more before submitting.

## Project name

Locked Route

## One line (under 100 characters)

Escrow for cross-border service deposits whose payout address cannot be redirected.

## Short description (under 300 characters)

A Soroban escrow for staged, cross-border service deposits. The money can only leave to the client, the provider's payout address or an agent, all named in the deal. Time rules let anyone trigger due releases and refunds. No admin key, no upgrade, no fee.

## In plain words

Locked Route is a digital safe for deposits you pay to someone you have never met, such as a freelancer, a host or an overseas seller. The money can only be paid to the people named in the deal or refunded to you, so a message saying "our payment details have changed" cannot redirect it.

## Links

| Item | Link |
|---|---|
| GitHub repository | https://github.com/thecalmbuilder/locked-route |
| Live site (testnet) | https://thecalmbuilder.github.io/locked-route/ |
| Showcase deal, no wallet needed | https://thecalmbuilder.github.io/locked-route/#/showcase |
| Contract on testnet | [`CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM`](https://stellar.expert/explorer/testnet/contract/CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM) |
| Release v1.0.0 (reproducible, attested) | https://github.com/thecalmbuilder/locked-route/releases/tag/v1.0.0 |
| Stellar Registry name | `unverified/locked-route`, version 1.0.0 |
| Full demo record | https://github.com/thecalmbuilder/locked-route/blob/main/docs/DEMO-RUN.md |

Demo transactions:

| What happened | Transaction |
|---|---|
| Anyone releases an approved stage: 45 XLM to the payout address, 5 XLM to the agent | https://stellar.expert/explorer/testnet/tx/c887ed41b49cff117e11515e73bc2f5104395270f5121b5e46a666dafa3e6b2c |
| The client cancels a payout change proposed with a stolen provider key | https://stellar.expert/explorer/testnet/tx/481b8e32b0b9c26ea01b3275c52cc75cc5a0a5c9239d41fb543be139072b22c9 |
| A stranger refunds the client after a missed delivery deadline | https://stellar.expert/explorer/testnet/tx/1d89fd43825d8f4f86d81bb01a9d4755e69aa58a61f8dc336bd1cb4d9c34450e |
| A stranger releases a stage after the client stayed silent | https://stellar.expert/explorer/testnet/tx/fe0030f4882ed84d2f42fa807eb3be802bd951bd9cef6c1f5d9ed8115ebaae56 |
| The resolver splits a frozen stage 60/40 between the two real sides | https://stellar.expert/explorer/testnet/tx/7e4cb598fa7c33bd5c4b72d16b53af85753825090d962e06c3063b528886ea3f |
| The client cancels: the undelivered stage goes back 75%, the provider side keeps a 25% fee | https://stellar.expert/explorer/testnet/tx/5176a3eff5234ced39d1a970e8a25c3e09fb09d6c27d0372f0aea5c62ef9f815 |

## Full description (Markdown)

### The problem

The costliest payment scam is the redirected payment: a convincing message says "our payment details have changed." The FBI's 2025 Internet Crime Report counts $3.05 billion in losses to business email compromise, and AI is making these messages more convincing. AI also makes contract bugs cheaper to find: in Anthropic's research, AI agents produced working exploits for 207 of 405 real, previously hacked smart contracts.

Clients who pay up front to someone abroad they have never met, such as a freelancer, a host or venue taking a booking deposit, or a seller shipping an order, carry this risk on every payment.

### What it does

Locked Route is an escrow contract on Stellar that assumes someone in the deal will be impersonated.

- **Fixed exits.** The deposit can only ever go to the client (refunds), the provider's payout address, or a referring agent (a fixed share). No function pays anyone else.
- **Locked payout route.** The client's funding call names the payout address and total it expects. Changing the payout address needs a provider proposal, a client confirmation naming the same address, and a waiting period that either side can stop.
- **Delayed release with a veto.** Approved work is paid after a set delay. Until it is paid, the client can freeze it.
- **Silence rules.** If the provider misses a delivery deadline, anyone can refund the client. If the client stays silent after delivery, anyone can release the payment.
- **Client cancellation.** The client can end the deal early. Each stage not yet delivered goes back at a refund rate fixed at creation, and the provider keeps the rest as a cancellation fee. A stage past its deadline goes back in full.
- **Disputes.** An optional resolver can split a frozen stage between the two real sides, and never receive money.
- **No admin key, no upgrade, no fee.**

### How it works

A provider creates a deal on the website with up to 12 stages, deadlines and waiting periods, then sends the deal link to the client. The client checks the terms on a public deal page and pays from a Stellar wallet. Each stage then settles by the rules above. The deal page shows what is held, where it can go, each stage's state, and the deal's on-chain history.

### What is on-chain

Everything that moves money. The contract holds the deposits and enforces every rule. The website is a static page with no server and no database. It reads the contract and asks the wallet to sign.

### How to run

```
cargo test        # contract tests
scripts/demo.sh   # six stories on testnet, about five minutes
cd web && npm ci && npm run dev
```

Needs Rust 1.100.1, Stellar CLI 30.0.1 and Node 22.12 or later. No secrets or environment variables. AGENTS.md lists every command with its expected output.

### Tests

Unit tests for every function and time boundary, an authority matrix that calls every signed function with every wrong signer, cancellation tests, six scenario tests, and a property test that runs thousands of random call sequences, including attacker accounts, and checks after every step that money only reaches the deal's exits, is conserved, stays fully backed, and follows the route and timing rules.

### Honest scope

Testnet only. The contract is tested, not audited. The demo uses native testnet XLM. The website's payout-change screens were not tested in a browser. Passkey sign-in was not built. The README has the full table.

## Video script (90 seconds, optional)

The owner chose no video. This script is ready if that changes.

| Time | Screen | Voice |
|---|---|---|
| 0:00 to 0:12 | Home page, the route map | "The costliest payment scam is a message saying our payment details have changed. Locked Route is an escrow where that message changes nothing." |
| 0:12 to 0:30 | The showcase deal, scroll to "Where this money can go" | "This is a live deal on Stellar testnet. The deposit can go to three addresses: the client, the provider's payout address, and the agent. They are named in the deal, and only the payout address can change, after the client confirms it. No other address can ever receive it." |
| 0:30 to 0:55 | Terminal: demo story 2, the blocked attempts | "Here an attacker has stolen the provider's key and proposes their own payout address. They cannot confirm it in the client's name, cannot apply it, and cannot release money early. The client sees the change on the deal page and cancels it." |
| 0:55 to 1:15 | Demo story 3, then the refund transaction on the explorer | "If the provider misses a deadline, anyone can refund the client. Here a stranger triggers it, and the money goes to the client. A stranger can trigger a refund but never receive it." |
| 1:15 to 1:30 | README threat table | "No admin key, no upgrade, no fee. The tests check after every random step that money only reaches the deal's own addresses. The code is open source on GitHub." |

## Cover image

If the form asks for one, use a screenshot of the home page at 1440 by 900 pixels. It shows the name, the headline and the route map. Do not add other artwork.
