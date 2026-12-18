//! The six stories that `scripts/demo.sh` runs on testnet, as tests.

use super::*;
use crate::{DealStatus, StageStatus};

/// Story 1: create, fund, deliver, approve, wait, release.
#[test]
fn story_1_happy_path() {
    let s = Setup::new();
    let id = s.create(&s.single_stage(STAGE_AMOUNT));
    s.fund(id);
    s.lr().mark_delivered(&id, &0);
    s.lr().approve(&id, &0);
    s.jump(RELEASE_DELAY);
    s.lr().release(&id, &0);

    assert_eq!(s.balance(&s.agent), STAGE_AMOUNT / 10);
    assert_eq!(s.balance(&s.payout), STAGE_AMOUNT - STAGE_AMOUNT / 10);
    assert_eq!(s.deal(id).status, DealStatus::Closed);
}

/// Story 2: an attacker who holds a copy of the provider's key tries to move
/// the money. Every attempt is rejected and no balance changes.
#[test]
fn story_2_redirect_attempt_is_blocked() {
    let s = Setup::new();
    let id = s.funded();
    let locked = s.balance(&s.contract);

    // With the provider's key the attacker can propose a new payout address...
    s.lr().propose_route(&id, &s.attacker);
    // ...but cannot confirm it, because that takes the client's signature, and
    // a confirmation signed as the client but naming another address fails.
    assert_eq!(
        flat(s.lr().try_confirm_route(&id, &s.bystander)),
        Err(Error::RouteMismatch)
    );
    // Applying an unconfirmed change fails, even after any amount of time.
    s.jump(ROUTE_DELAY * 10);
    assert_eq!(flat(s.lr().try_apply_route(&id)), Err(Error::WrongStatus));
    // The client sees the pending change and cancels it.
    s.lr().cancel_route(&id, &s.client);

    // Early release and wrong-role calls also fail.
    s.lr().mark_delivered(&id, &0);
    assert_eq!(flat(s.lr().try_release(&id, &0)), Err(Error::TooEarly));
    assert_eq!(flat(s.lr().try_claim_refund(&id, &1)), Err(Error::TooEarly));
    assert_eq!(
        flat(s.lr().try_offer_settlement(&id, &1, &s.attacker, &10_000)),
        Err(Error::NotAuthorized)
    );

    assert_eq!(s.balance(&s.contract), locked);
    assert_eq!(s.balance(&s.attacker), 0);
    assert_eq!(s.deal(id).payout, s.payout);
}

/// Story 3: the provider never delivers. A bystander triggers the refund.
#[test]
fn story_3_missed_deadline_refund_by_anyone() {
    let s = Setup::new();
    let id = s.create(&s.single_stage(STAGE_AMOUNT));
    s.fund(id);
    let before = s.balance(&s.client);
    s.jump(DELIVER_WITHIN + 1);
    // Nothing is mocked for the bystander: the call needs no signature.
    s.env.set_auths(&[]);
    s.lr().claim_refund(&id, &0);
    s.env.mock_all_auths();
    assert_eq!(s.balance(&s.client), before + STAGE_AMOUNT);
    assert_eq!(s.balance(&s.bystander), 0);
}

/// Story 4: the provider delivers, the client stays silent. A bystander
/// triggers the release after the silence window.
#[test]
fn story_4_silent_client_release_by_anyone() {
    let s = Setup::new();
    let id = s.create(&s.single_stage(STAGE_AMOUNT));
    s.fund(id);
    s.lr().mark_delivered(&id, &0);
    s.jump(SILENCE);
    s.env.set_auths(&[]);
    s.lr().release(&id, &0);
    s.env.mock_all_auths();
    assert_eq!(s.balance(&s.payout) + s.balance(&s.agent), STAGE_AMOUNT);
    assert_eq!(s.deal(id).stages.get(0).unwrap().status, StageStatus::Paid);
}

/// Story 5: the client freezes an approved stage; the resolver splits it 60/40.
/// Only the client, the payout address and the agent receive anything.
#[test]
fn story_5_freeze_and_resolve() {
    let s = Setup::new();
    let id = s.create(&s.single_stage(STAGE_AMOUNT));
    s.fund(id);
    s.lr().mark_delivered(&id, &0);
    s.lr().approve(&id, &0);
    s.lr().freeze(&id, &0);
    s.jump(RELEASE_DELAY);
    assert_eq!(flat(s.lr().try_release(&id, &0)), Err(Error::WrongStatus));

    let client_before = s.balance(&s.client);
    s.lr().resolve(&id, &0, &6_000);
    let provider_side = STAGE_AMOUNT * 6 / 10;
    assert_eq!(
        s.balance(&s.client) - client_before,
        STAGE_AMOUNT - provider_side
    );
    assert_eq!(s.balance(&s.payout) + s.balance(&s.agent), provider_side);
    assert_eq!(s.balance(&s.resolver), 0);
    assert_eq!(s.balance(&s.contract), 0);
}

/// Story 6: the provider delivers stage 0, then the client cancels. Stage 1
/// goes back at its refund rate, the provider side keeps the rest, and the
/// delivered stage is left to its own rules. Only the client can cancel.
#[test]
fn story_6_client_cancels() {
    let s = Setup::new();
    let id = s.create(&s.terms(2));
    s.fund(id);
    s.lr().mark_delivered(&id, &0);

    s.env.set_auths(&[]);
    assert!(failed(s.lr().try_cancel_deal(&id)));
    s.env.mock_all_auths();

    let client_before = s.balance(&s.client);
    s.lr().cancel_deal(&id);

    let refund = STAGE_AMOUNT / 4 * 3;
    assert_eq!(s.balance(&s.client) - client_before, refund);
    assert_eq!(
        s.balance(&s.payout) + s.balance(&s.agent),
        STAGE_AMOUNT - refund
    );
    let deal = s.deal(id);
    assert!(matches!(
        deal.stages.get(0).unwrap().status,
        StageStatus::Delivered(_)
    ));
    assert_eq!(deal.status, DealStatus::Funded);
}
