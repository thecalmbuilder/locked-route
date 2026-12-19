//! Client cancellation (stretch S1). The client may end a funded deal early.
//! Each stage the provider has not yet delivered is split by the refund rate
//! fixed for it at creation: that share back to the client, the rest to the
//! provider side as a cancellation fee. A stage whose delivery deadline has
//! already passed goes back to the client in full, as `claim_refund` would.

use super::*;
use crate::{DealStatus, StageStatus, BPS_DENOMINATOR};
use soroban_sdk::testutils::Events as _;

fn cancel(s: &Setup, id: u64) -> Result<(), Error> {
    flat(s.lr().try_cancel_deal(&id))
}

/// Client, payout and agent amounts for one stage of `STAGE_AMOUNT` at `rate`.
fn shares(rate: u32) -> (i128, i128, i128) {
    let provider_side = crate::bps_of(STAGE_AMOUNT, BPS_DENOMINATOR - rate);
    let agent = crate::bps_of(provider_side, AGENT_BPS);
    (STAGE_AMOUNT - provider_side, provider_side - agent, agent)
}

#[test]
fn cancel_splits_every_undelivered_stage_by_its_rate() {
    let s = Setup::new();
    let id = s.funded();
    let client_before = s.balance(&s.client);

    cancel(&s, id).unwrap();

    let deal = s.deal(id);
    for st in deal.stages.iter() {
        assert_eq!(st.status, StageStatus::Split(BPS_DENOMINATOR - CANCEL_BPS));
    }
    assert_eq!(deal.status, DealStatus::Closed);
    let (client, payout, agent) = shares(CANCEL_BPS);
    assert_eq!(client, 7_500_000_000);
    assert_eq!(s.balance(&s.client) - client_before, 3 * client);
    assert_eq!(s.balance(&s.payout), 3 * payout);
    assert_eq!(s.balance(&s.agent), 3 * agent);
    assert_eq!(s.balance(&s.contract), 0);
}

#[test]
fn cancel_settles_a_deal_with_the_most_stages() {
    // The heaviest call the contract has: each of the 12 stages pays the
    // client, the payout address and the agent. The same call on testnet
    // (deal 17) used 10,252 of the 16,384 event bytes a transaction may emit.
    let s = Setup::new();
    let id = s.create(&s.terms(crate::MAX_STAGES));
    s.fund(id);
    let client_before = s.balance(&s.client);

    // The call itself uses about 9 million instructions and 2 MB here. The
    // test host's diagnostic recording of it needs about 49 MB of the 40 MB it
    // is allowed, a limit that exists only in tests, so lift the limits and
    // check the call's own use instead.
    s.env.cost_estimate().budget().reset_unlimited();
    cancel(&s, id).unwrap();
    let budget = s.env.cost_estimate().budget();
    assert!(budget.cpu_instruction_cost() < 100_000_000);
    assert!(budget.memory_bytes_cost() < 40 * 1024 * 1024);

    assert_eq!(s.deal(id).status, DealStatus::Closed);
    let n = crate::MAX_STAGES as i128;
    let (client, payout, agent) = shares(CANCEL_BPS);
    assert_eq!(s.balance(&s.client) - client_before, n * client);
    assert_eq!(s.balance(&s.payout), n * payout);
    assert_eq!(s.balance(&s.agent), n * agent);
    assert_eq!(s.balance(&s.contract), 0);
}

#[test]
fn cancel_leaves_delivered_approved_and_frozen_stages_alone() {
    let s = Setup::new();
    let id = s.create(&s.terms(4));
    s.fund(id);
    let lr = s.lr();
    lr.mark_delivered(&id, &0);
    lr.approve(&id, &1);
    lr.mark_delivered(&id, &2);
    lr.freeze(&id, &2);

    cancel(&s, id).unwrap();

    let deal = s.deal(id);
    assert!(matches!(
        deal.stages.get(0).unwrap().status,
        StageStatus::Delivered(_)
    ));
    assert!(matches!(
        deal.stages.get(1).unwrap().status,
        StageStatus::Approved(_)
    ));
    assert_eq!(deal.stages.get(2).unwrap().status, StageStatus::Disputed);
    assert_eq!(
        deal.stages.get(3).unwrap().status,
        StageStatus::Split(BPS_DENOMINATOR - CANCEL_BPS)
    );
    assert_eq!(deal.status, DealStatus::Funded);
    assert_eq!(s.balance(&s.contract), 3 * STAGE_AMOUNT);
}

#[test]
fn cancel_at_the_deadline_charges_the_fee_and_after_it_refunds_in_full() {
    // At the deadline the provider could still deliver, so the fee applies.
    let s = Setup::new();
    let id = s.funded();
    s.set_time(START + DELIVER_WITHIN);
    cancel(&s, id).unwrap();
    let st = s.deal(id).stages.get(0).unwrap();
    assert_eq!(st.status, StageStatus::Split(BPS_DENOMINATOR - CANCEL_BPS));

    // One second later the deadline is missed: no fee, a full refund.
    let s = Setup::new();
    let id = s.funded();
    let client_before = s.balance(&s.client);
    s.set_time(START + DELIVER_WITHIN + 1);
    cancel(&s, id).unwrap();
    for st in s.deal(id).stages.iter() {
        assert_eq!(st.status, StageStatus::Refunded);
    }
    assert_eq!(s.balance(&s.client) - client_before, 3 * STAGE_AMOUNT);
    assert_eq!(s.balance(&s.payout), 0);
    assert_eq!(s.balance(&s.agent), 0);
}

#[test]
fn cancel_rate_extremes() {
    for (rate, client) in [(0, 0), (BPS_DENOMINATOR, STAGE_AMOUNT)] {
        let s = Setup::new();
        let mut t = s.terms(1);
        let mut st = t.stages.get(0).unwrap();
        st.cancel_refund_bps = rate;
        t.stages.set(0, st);
        let id = s.create(&t);
        s.fund(id);
        let before = s.balance(&s.client);
        cancel(&s, id).unwrap();
        assert_eq!(s.balance(&s.client) - before, client);
        assert_eq!(s.balance(&s.contract), 0);
    }
}

#[test]
fn create_rejects_a_rate_above_one_hundred_percent() {
    let s = Setup::new();
    let mut t = s.terms(2);
    let mut st = t.stages.get(1).unwrap();
    st.cancel_refund_bps = BPS_DENOMINATOR + 1;
    t.stages.set(1, st.clone());
    assert_eq!(s.try_create(&t), Err(Error::InvalidTerms));

    st.cancel_refund_bps = BPS_DENOMINATOR;
    t.stages.set(1, st);
    assert!(s.try_create(&t).is_ok());
}

#[test]
fn cancel_needs_a_funded_deal_with_an_undelivered_stage() {
    let s = Setup::new();
    let open = s.create(&s.terms(1));
    assert_eq!(cancel(&s, open), Err(Error::WrongStatus));
    assert_eq!(cancel(&s, 99), Err(Error::NotFound));

    let id = s.create(&s.terms(1));
    s.fund(id);
    s.lr().mark_delivered(&id, &0);
    assert_eq!(cancel(&s, id), Err(Error::WrongStatus));

    let id = s.funded();
    cancel(&s, id).unwrap();
    assert_eq!(cancel(&s, id), Err(Error::WrongStatus));
}

#[test]
fn cancel_drops_a_pending_route_change_when_the_deal_closes() {
    let s = Setup::new();
    let id = s.funded();
    s.lr().propose_route(&id, &s.attacker);
    cancel(&s, id).unwrap();
    let deal = s.deal(id);
    assert_eq!(deal.status, DealStatus::Closed);
    assert_eq!(deal.pending_payout, None);
}

#[test]
fn cancel_emits_one_event_per_stage_and_one_for_the_deal() {
    let s = Setup::new();
    let id = s.funded();
    cancel(&s, id).unwrap();
    let events = s.env.events().all().filter_by_contract(&s.contract);
    // Three Split events, DealClosed, and ClientCancelled.
    assert_eq!(events.events().len(), 5);
}
