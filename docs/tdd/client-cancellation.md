# Test evidence: client cancellation (stretch S1)

Built test-first on December 18, 2026. Design and the reason it replaces the spec's provider-declared rejection: `docs/BUILD-SPEC.md`, decision log.

## Journeys

- As a client, I can end a deal early and get back each undelivered stage at the refund rate agreed at creation, so a deal that is going nowhere does not hold my money.
- As a provider, I keep the agreed cancellation fee on stages I have not delivered yet, and nothing I have already delivered is touched.
- As anyone, I can rely on cancellation never paying an address outside the deal and never charging a fee once the provider missed a deadline.

## Red, green, mutation

| Stage | Commit | Command | Result |
|---|---|---|---|
| RED | `f2d49a0` | `cargo test --release cancel` | Did not compile: `StageTerms` had no `cancel_refund_bps`, the client had no `cancel_deal` |
| GREEN | `91cd8c4` | `cargo test --release cancel` | 11 passed |
| Property test | `941ec7e` | `PROPTEST_CASES=1000 cargo test --release` | 58 passed (59 with the story 6 scenario) |
| Mutation | not committed | Fee computed as the refund rate instead of `10000 - rate` | Property test failed at the cancellation check; code restored |
| Testnet | not committed | `scripts/demo.sh --fresh` | Story 6 on a test deployment: payout and agent received exactly 25% of the stage; the provider's attempt to cancel in the client's name was blocked |
| Website | `7cd2fc6` | `npm test`, `npm run test:testnet` | 34 unit tests passed; the testnet flow test passed against the test deployment |

## What the tests guarantee

| # | Guarantee | Test |
|---|---|---|
| 1 | Each pending stage is split at its own rate; client, payout and agent amounts are exact | `cancel.rs: cancel_splits_every_undelivered_stage_by_its_rate` |
| 2 | Delivered, approved and frozen stages are untouched; the deal stays funded | `cancel.rs: cancel_leaves_delivered_approved_and_frozen_stages_alone` |
| 3 | At the deadline the fee applies; one second later the stage is refunded in full | `cancel.rs: cancel_at_the_deadline_charges_the_fee_and_after_it_refunds_in_full` |
| 4 | Rates of 0% and 100% work and leave nothing in the contract | `cancel.rs: cancel_rate_extremes` |
| 5 | A rate above 100% is rejected at creation | `cancel.rs: create_rejects_a_rate_above_one_hundred_percent` |
| 6 | Cancel needs a funded deal with a pending stage, and works once | `cancel.rs: cancel_needs_a_funded_deal_with_an_undelivered_stage` |
| 7 | A closing cancellation drops a pending payout change | `cancel.rs: cancel_drops_a_pending_route_change_when_the_deal_closes` |
| 8 | Only the client can sign `cancel_deal` | `authority.rs: cancel_deal_signer`, `scenarios.rs: story_6_client_cancels` |
| 9 | Under random call sequences with random rates, cancellation settles exactly the pending stages at their rates, charges no fee past a deadline, and I1 to I5 still hold | `properties.rs`, operation 14 |
| 10 | The website's preview matches the contract's rounding | `rules.test.ts: cancelPreview` |

## Gaps

- The website's cancel panel needs the client's wallet, so it was checked by unit tests and code review, not by signing in a browser.
- The release build of this code, its deployment and `scripts/verify-build.sh` follow in the v1.0.0 release.
