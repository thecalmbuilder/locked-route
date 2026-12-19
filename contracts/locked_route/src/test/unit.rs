//! One test group per contract function: the success case, every failure
//! case, and both sides of every time boundary.

use super::*;
use crate::{bps_of, DealStatus, StageStatus, MAX_DURATION};
use soroban_sdk::testutils::Events as _;

// ----- create_deal -----------------------------------------------------------------

#[test]
fn create_stores_open_deal_and_counts() {
    let s = Setup::new();
    assert_eq!(s.lr().deal_count(), 0);
    let id = s.create(&s.terms(3));
    assert_eq!(id, 0);
    assert_eq!(s.lr().deal_count(), 1);

    let d = s.deal(id);
    assert_eq!(d.status, DealStatus::Open);
    assert_eq!(d.total, 3 * STAGE_AMOUNT);
    assert_eq!(d.provider, s.provider);
    assert_eq!(d.payout, s.payout);
    assert_eq!(d.funded_at, None);
    assert!(d.stages.iter().all(|st| st.status == StageStatus::Pending));
    assert_eq!(s.create(&s.terms(1)), 1);
}

#[test]
fn create_rejects_stage_count_out_of_range() {
    let s = Setup::new();
    assert_eq!(s.try_create(&s.terms(0)), Err(Error::InvalidTerms));
    assert_eq!(s.try_create(&s.terms(13)), Err(Error::InvalidTerms));
    assert!(s.try_create(&s.terms(12)).is_ok());
}

#[test]
fn create_rejects_bad_amounts() {
    let s = Setup::new();
    assert_eq!(s.try_create(&s.single_stage(0)), Err(Error::InvalidTerms));
    assert_eq!(s.try_create(&s.single_stage(-5)), Err(Error::InvalidTerms));
    assert!(s.try_create(&s.single_stage(1)).is_ok());

    let mut t = s.terms(2);
    t.stages = vec![
        &s.env,
        StageTerms {
            amount: i128::MAX,
            deliver_within: DELIVER_WITHIN,
            cancel_refund_bps: CANCEL_BPS,
        },
        StageTerms {
            amount: 1,
            deliver_within: DELIVER_WITHIN,
            cancel_refund_bps: CANCEL_BPS,
        },
    ];
    assert_eq!(s.try_create(&t), Err(Error::Overflow));
}

#[test]
fn create_rejects_bad_agent_terms() {
    let s = Setup::new();
    let mut t = s.terms(1);
    t.agent_bps = 5_001;
    assert_eq!(s.try_create(&t), Err(Error::InvalidTerms));
    t.agent_bps = 5_000;
    assert!(s.try_create(&t).is_ok());

    let mut t = s.terms(1);
    t.agent = None;
    assert_eq!(s.try_create(&t), Err(Error::InvalidTerms));
    t.agent_bps = 0;
    assert!(s.try_create(&t).is_ok());
}

#[test]
fn create_rejects_durations_out_of_range() {
    let s = Setup::new();
    type Field = fn(&mut DealTerms, u64);
    let fields: [Field; 4] = [
        |t, v| t.release_delay = v,
        |t, v| t.silence_window = v,
        |t, v| t.route_change_delay = v,
        |t, v| {
            let mut st = t.stages.get(0).unwrap();
            st.deliver_within = v;
            t.stages.set(0, st);
        },
    ];
    for set in fields {
        for (value, ok) in [
            (0, false),
            (1, true),
            (MAX_DURATION, true),
            (MAX_DURATION + 1, false),
        ] {
            let mut t = s.terms(1);
            set(&mut t, value);
            assert_eq!(s.try_create(&t).is_ok(), ok, "value {value}");
            if !ok {
                assert_eq!(s.try_create(&t), Err(Error::InvalidTerms));
            }
        }
    }
}

#[test]
fn create_fund_by_boundaries() {
    let s = Setup::new();
    let mut t = s.terms(1);
    t.fund_by = s.now();
    assert_eq!(s.try_create(&t), Err(Error::InvalidTerms));
    t.fund_by = s.now() + 1;
    assert!(s.try_create(&t).is_ok());
    t.fund_by = s.now() + MAX_DURATION;
    assert!(s.try_create(&t).is_ok());
    t.fund_by = s.now() + MAX_DURATION + 1;
    assert_eq!(s.try_create(&t), Err(Error::InvalidTerms));
}

#[test]
fn create_rejects_overlapping_roles() {
    let s = Setup::new();
    let cases: [fn(&Setup, &mut DealTerms); 9] = [
        |s, t| t.payout = s.client.clone(),
        |s, t| t.client = Some(s.provider.clone()),
        |s, t| t.client = Some(s.agent.clone()),
        |s, t| t.resolver = Some(s.provider.clone()),
        |s, t| t.resolver = Some(s.payout.clone()),
        |s, t| t.resolver = Some(s.client.clone()),
        |s, t| t.resolver = Some(s.agent.clone()),
        |s, t| t.payout = s.contract.clone(),
        |s, t| t.agent = Some(s.contract.clone()),
    ];
    for (i, change) in cases.iter().enumerate() {
        let mut t = s.terms(1);
        change(&s, &mut t);
        assert_eq!(s.try_create(&t), Err(Error::InvalidTerms), "case {i}");
    }
    // The payout address may be the provider's own signing address.
    let mut t = s.terms(1);
    t.payout = s.provider.clone();
    assert!(s.try_create(&t).is_ok());
}

#[test]
fn create_emits_event_with_deal_id_topic() {
    let s = Setup::new();
    s.create(&s.terms(1));
    let events = s.env.events().all().filter_by_contract(&s.contract);
    assert_eq!(events.events().len(), 1);
}

// ----- cancel_unfunded ---------------------------------------------------------------

#[test]
fn cancel_unfunded_paths() {
    let s = Setup::new();
    let id = s.create(&s.terms(1));
    s.lr().cancel_unfunded(&id);
    assert_eq!(s.deal(id).status, DealStatus::Cancelled);
    assert_eq!(
        flat(s.lr().try_cancel_unfunded(&id)),
        Err(Error::WrongStatus)
    );
    let d = s.deal(id);
    assert_eq!(
        flat(s.lr().try_fund(&id, &s.client, &d.payout, &d.total)),
        Err(Error::WrongStatus)
    );

    let funded = s.funded();
    assert_eq!(
        flat(s.lr().try_cancel_unfunded(&funded)),
        Err(Error::WrongStatus)
    );
    assert_eq!(flat(s.lr().try_cancel_unfunded(&99)), Err(Error::NotFound));
}

// ----- fund ----------------------------------------------------------------------------

#[test]
fn fund_moves_total_into_contract() {
    let s = Setup::new();
    let id = s.create(&s.terms(3));
    s.fund(id);
    let d = s.deal(id);
    assert_eq!(d.status, DealStatus::Funded);
    assert_eq!(d.funded_at, Some(START));
    assert_eq!(s.balance(&s.contract), 3 * STAGE_AMOUNT);
    assert_eq!(
        s.balance(&s.client),
        CLIENT_START_BALANCE - 3 * STAGE_AMOUNT
    );
    assert_eq!(
        flat(s.lr().try_fund(&id, &s.client, &s.payout, &d.total)),
        Err(Error::WrongStatus)
    );
}

#[test]
fn fund_checks_signed_payout_and_total() {
    let s = Setup::new();
    let id = s.create(&s.terms(2));
    let total = 2 * STAGE_AMOUNT;
    assert_eq!(
        flat(s.lr().try_fund(&id, &s.client, &s.attacker, &total)),
        Err(Error::RouteMismatch)
    );
    assert_eq!(
        flat(s.lr().try_fund(&id, &s.client, &s.payout, &(total - 1))),
        Err(Error::AmountMismatch)
    );
    assert_eq!(s.balance(&s.contract), 0);
}

#[test]
fn fund_named_client_only() {
    let s = Setup::new();
    let id = s.create(&s.terms(1));
    s.mint(&s.attacker, STAGE_AMOUNT);
    assert_eq!(
        flat(s.lr().try_fund(&id, &s.attacker, &s.payout, &STAGE_AMOUNT)),
        Err(Error::NotAuthorized)
    );
}

#[test]
fn fund_open_deal_sets_client_but_not_from_another_role() {
    let s = Setup::new();
    let mut t = s.terms(1);
    t.client = None;
    let id = s.create(&t);
    for role in [&s.payout, &s.provider, &s.agent, &s.resolver] {
        s.mint(role, STAGE_AMOUNT);
        assert_eq!(
            flat(s.lr().try_fund(&id, role, &s.payout, &STAGE_AMOUNT)),
            Err(Error::NotAuthorized)
        );
    }
    s.mint(&s.bystander, STAGE_AMOUNT);
    s.lr().fund(&id, &s.bystander, &s.payout, &STAGE_AMOUNT);
    assert_eq!(s.deal(id).client, Some(s.bystander.clone()));
}

#[test]
fn fund_by_boundary() {
    let s = Setup::new();
    let a = s.create(&s.terms(1));
    let b = s.create(&s.terms(1));
    s.set_time(START + FUND_WINDOW);
    s.fund(a);
    s.set_time(START + FUND_WINDOW + 1);
    assert_eq!(
        flat(s.lr().try_fund(&b, &s.client, &s.payout, &STAGE_AMOUNT)),
        Err(Error::TooLate)
    );
}

#[test]
fn fund_fails_without_balance() {
    let s = Setup::new();
    let id = s.create(&s.single_stage(CLIENT_START_BALANCE + 1));
    assert!(failed(s.lr().try_fund(
        &id,
        &s.client,
        &s.payout,
        &(CLIENT_START_BALANCE + 1)
    )));
    assert_eq!(s.deal(id).status, DealStatus::Open);
}

// ----- mark_delivered ----------------------------------------------------------------

#[test]
fn mark_delivered_deadline_boundary() {
    let s = Setup::new();
    let id = s.funded();
    s.set_time(START + DELIVER_WITHIN);
    s.lr().mark_delivered(&id, &0);
    assert_eq!(
        s.deal(id).stages.get(0).unwrap().status,
        StageStatus::Delivered(START + DELIVER_WITHIN)
    );
    s.set_time(START + DELIVER_WITHIN + 1);
    assert_eq!(
        flat(s.lr().try_mark_delivered(&id, &1)),
        Err(Error::TooLate)
    );
}

#[test]
fn mark_delivered_status_checks() {
    let s = Setup::new();
    let open = s.create(&s.terms(1));
    assert_eq!(
        flat(s.lr().try_mark_delivered(&open, &0)),
        Err(Error::WrongStatus)
    );
    let id = s.funded();
    s.lr().mark_delivered(&id, &0);
    assert_eq!(
        flat(s.lr().try_mark_delivered(&id, &0)),
        Err(Error::WrongStatus)
    );
    assert_eq!(
        flat(s.lr().try_mark_delivered(&id, &3)),
        Err(Error::NotFound)
    );
    assert_eq!(
        flat(s.lr().try_mark_delivered(&77, &0)),
        Err(Error::NotFound)
    );
}

// ----- approve and freeze --------------------------------------------------------------

#[test]
fn approve_from_pending_or_delivered() {
    let s = Setup::new();
    let id = s.funded();
    s.lr().approve(&id, &0);
    assert_eq!(
        s.deal(id).stages.get(0).unwrap().status,
        StageStatus::Approved(START + RELEASE_DELAY)
    );
    s.lr().mark_delivered(&id, &1);
    s.jump(10);
    s.lr().approve(&id, &1);
    assert_eq!(
        s.deal(id).stages.get(1).unwrap().status,
        StageStatus::Approved(START + 10 + RELEASE_DELAY)
    );
    assert_eq!(flat(s.lr().try_approve(&id, &1)), Err(Error::WrongStatus));
}

#[test]
fn freeze_only_delivered_or_approved() {
    let s = Setup::new();
    let id = s.funded();
    assert_eq!(flat(s.lr().try_freeze(&id, &0)), Err(Error::WrongStatus));
    s.lr().mark_delivered(&id, &0);
    s.lr().freeze(&id, &0);
    s.lr().approve(&id, &1);
    s.lr().freeze(&id, &1);
    let d = s.deal(id);
    assert_eq!(d.stages.get(0).unwrap().status, StageStatus::Disputed);
    assert_eq!(d.stages.get(1).unwrap().status, StageStatus::Disputed);
    assert_eq!(flat(s.lr().try_freeze(&id, &1)), Err(Error::WrongStatus));
    assert_eq!(flat(s.lr().try_approve(&id, &1)), Err(Error::WrongStatus));
}

#[test]
fn freeze_stays_possible_until_the_stage_is_paid() {
    // The end of a waiting time lets anyone release the stage. It does not end
    // the client's veto: until someone calls release, the client can freeze.
    let s = Setup::new();
    let id = s.funded();
    s.lr().mark_delivered(&id, &0);
    s.lr().approve(&id, &1);
    s.lr().mark_delivered(&id, &2);
    s.set_time(START + SILENCE);

    s.lr().freeze(&id, &0);
    s.lr().freeze(&id, &1);
    assert_eq!(flat(s.lr().try_release(&id, &0)), Err(Error::WrongStatus));
    assert_eq!(flat(s.lr().try_release(&id, &1)), Err(Error::WrongStatus));

    // Stage 2 was releasable at the same moment. Once paid, it cannot be frozen.
    s.lr().release(&id, &2);
    assert_eq!(flat(s.lr().try_freeze(&id, &2)), Err(Error::WrongStatus));
}

// ----- release ---------------------------------------------------------------------------

#[test]
fn release_after_approval_boundary_and_split_with_agent() {
    let s = Setup::new();
    let id = s.funded();
    s.lr().mark_delivered(&id, &0);
    s.lr().approve(&id, &0);
    s.set_time(START + RELEASE_DELAY - 1);
    assert_eq!(flat(s.lr().try_release(&id, &0)), Err(Error::TooEarly));
    s.set_time(START + RELEASE_DELAY);
    s.lr().release(&id, &0);

    let agent_cut = STAGE_AMOUNT / 10;
    assert_eq!(s.balance(&s.agent), agent_cut);
    assert_eq!(s.balance(&s.payout), STAGE_AMOUNT - agent_cut);
    assert_eq!(s.balance(&s.contract), 2 * STAGE_AMOUNT);
    assert_eq!(s.deal(id).stages.get(0).unwrap().status, StageStatus::Paid);
    assert_eq!(flat(s.lr().try_release(&id, &0)), Err(Error::WrongStatus));
}

#[test]
fn release_after_silence_boundary() {
    let s = Setup::new();
    let id = s.funded();
    s.lr().mark_delivered(&id, &0);
    s.set_time(START + SILENCE - 1);
    assert_eq!(flat(s.lr().try_release(&id, &0)), Err(Error::TooEarly));
    s.set_time(START + SILENCE);
    s.lr().release(&id, &0);
    assert_eq!(s.balance(&s.payout) + s.balance(&s.agent), STAGE_AMOUNT);
}

#[test]
fn release_rejects_pending_and_disputed() {
    let s = Setup::new();
    let id = s.funded();
    s.jump(MAX_DURATION);
    assert_eq!(flat(s.lr().try_release(&id, &0)), Err(Error::WrongStatus));
    let id = s.funded();
    s.lr().mark_delivered(&id, &0);
    s.lr().freeze(&id, &0);
    s.jump(SILENCE + 1);
    assert_eq!(flat(s.lr().try_release(&id, &0)), Err(Error::WrongStatus));
}

#[test]
fn agent_rounding_favors_payout_and_leaves_nothing() {
    let s = Setup::new();
    let id = s.create(&s.single_stage(999));
    s.fund(id);
    s.lr().approve(&id, &0);
    s.jump(RELEASE_DELAY);
    s.lr().release(&id, &0);
    assert_eq!(s.balance(&s.agent), 99);
    assert_eq!(s.balance(&s.payout), 900);
    assert_eq!(s.balance(&s.contract), 0);
}

// ----- claim_refund and refund_stage --------------------------------------------------------

#[test]
fn claim_refund_deadline_boundary() {
    let s = Setup::new();
    let id = s.funded();
    s.set_time(START + DELIVER_WITHIN);
    assert_eq!(flat(s.lr().try_claim_refund(&id, &0)), Err(Error::TooEarly));
    s.set_time(START + DELIVER_WITHIN + 1);
    let before = s.balance(&s.client);
    s.lr().claim_refund(&id, &0);
    assert_eq!(s.balance(&s.client), before + STAGE_AMOUNT);
    assert_eq!(
        s.deal(id).stages.get(0).unwrap().status,
        StageStatus::Refunded
    );
    assert_eq!(
        flat(s.lr().try_claim_refund(&id, &0)),
        Err(Error::WrongStatus)
    );
}

#[test]
fn claim_refund_not_after_delivery_claim() {
    let s = Setup::new();
    let id = s.funded();
    s.lr().mark_delivered(&id, &0);
    s.jump(DELIVER_WITHIN + 1);
    assert_eq!(
        flat(s.lr().try_claim_refund(&id, &0)),
        Err(Error::WrongStatus)
    );
}

#[test]
fn refund_stage_from_every_open_status() {
    let s = Setup::new();
    let id = s.create(&s.terms(4));
    s.fund(id);
    s.lr().mark_delivered(&id, &1);
    s.lr().approve(&id, &2);
    s.lr().mark_delivered(&id, &3);
    s.lr().freeze(&id, &3);
    let before = s.balance(&s.client);
    for i in 0..4u32 {
        s.lr().refund_stage(&id, &i);
    }
    assert_eq!(s.balance(&s.client), before + 4 * STAGE_AMOUNT);
    assert_eq!(s.deal(id).status, DealStatus::Closed);
    assert_eq!(
        flat(s.lr().try_refund_stage(&id, &0)),
        Err(Error::WrongStatus)
    );
}

// ----- settlement and resolve -------------------------------------------------------------

#[test]
fn settlement_offer_and_accept_split_exactly() {
    let s = Setup::new();
    let id = s.create(&s.single_stage(1_001));
    s.fund(id);
    s.lr().offer_settlement(&id, &0, &s.client, &3_333);
    let before = s.balance(&s.client);
    s.lr().accept_settlement(&id, &0, &s.provider, &3_333);
    // Provider side floor(1001 * 0.3333) = 333; agent 10% of that = 33.
    assert_eq!(s.balance(&s.client) - before, 668);
    assert_eq!(s.balance(&s.payout), 300);
    assert_eq!(s.balance(&s.agent), 33);
    assert_eq!(s.balance(&s.contract), 0);
    assert_eq!(
        s.deal(id).stages.get(0).unwrap().status,
        StageStatus::Split(3_333)
    );
}

#[test]
fn settlement_failures() {
    let s = Setup::new();
    let id = s.funded();
    assert_eq!(
        flat(s.lr().try_accept_settlement(&id, &0, &s.provider, &5_000)),
        Err(Error::OfferMismatch)
    );
    assert_eq!(
        flat(s.lr().try_offer_settlement(&id, &0, &s.client, &10_001)),
        Err(Error::InvalidTerms)
    );
    s.lr().offer_settlement(&id, &0, &s.client, &5_000);
    assert_eq!(
        flat(s.lr().try_accept_settlement(&id, &0, &s.client, &5_000)),
        Err(Error::NotAuthorized)
    );
    assert_eq!(
        flat(s.lr().try_accept_settlement(&id, &0, &s.provider, &5_001)),
        Err(Error::OfferMismatch)
    );
    // A counter-offer replaces the first one.
    s.lr().offer_settlement(&id, &0, &s.provider, &7_000);
    assert_eq!(
        flat(s.lr().try_accept_settlement(&id, &0, &s.provider, &7_000)),
        Err(Error::NotAuthorized)
    );
    s.lr().accept_settlement(&id, &0, &s.client, &7_000);
    assert_eq!(
        flat(s.lr().try_offer_settlement(&id, &0, &s.client, &1)),
        Err(Error::WrongStatus)
    );
}

#[test]
fn standing_offer_survives_stage_changes_until_replaced() {
    // An offer has no expiry. It stands until it is accepted, replaced, or the
    // stage settles, so its maker withdraws it by making a new offer.
    let s = Setup::new();
    let id = s.funded();
    s.lr().offer_settlement(&id, &0, &s.provider, &2_000);
    s.lr().mark_delivered(&id, &0);
    s.lr().approve(&id, &0);
    let st = s.deal(id).stages.get(0).unwrap();
    assert_eq!(st.offer_by, Some(s.provider.clone()));
    assert_eq!(st.offer_bps, 2_000);
    s.lr().accept_settlement(&id, &0, &s.client, &2_000);
    assert_eq!(
        s.deal(id).stages.get(0).unwrap().status,
        StageStatus::Split(2_000)
    );

    s.lr().offer_settlement(&id, &1, &s.provider, &2_000);
    s.lr().offer_settlement(&id, &1, &s.provider, &10_000);
    assert_eq!(
        flat(s.lr().try_accept_settlement(&id, &1, &s.client, &2_000)),
        Err(Error::OfferMismatch)
    );
}

#[test]
fn resolve_disputed_stage() {
    let s = Setup::new();
    let id = s.funded();
    s.lr().mark_delivered(&id, &0);
    assert_eq!(
        flat(s.lr().try_resolve(&id, &0, &6_000)),
        Err(Error::WrongStatus)
    );
    s.lr().freeze(&id, &0);
    assert_eq!(
        flat(s.lr().try_resolve(&id, &0, &10_001)),
        Err(Error::InvalidTerms)
    );
    let before = s.balance(&s.client);
    s.lr().resolve(&id, &0, &6_000);
    let provider_side = STAGE_AMOUNT * 6 / 10;
    assert_eq!(s.balance(&s.client) - before, STAGE_AMOUNT - provider_side);
    assert_eq!(s.balance(&s.agent), provider_side / 10);
    assert_eq!(s.balance(&s.payout), provider_side - provider_side / 10);
    assert_eq!(s.balance(&s.resolver), 0);
    assert_eq!(
        flat(s.lr().try_resolve(&id, &0, &6_000)),
        Err(Error::WrongStatus)
    );
}

#[test]
fn resolve_without_resolver() {
    let s = Setup::new();
    let mut t = s.terms(1);
    t.resolver = None;
    let id = s.create(&t);
    s.fund(id);
    s.lr().mark_delivered(&id, &0);
    s.lr().freeze(&id, &0);
    assert_eq!(
        flat(s.lr().try_resolve(&id, &0, &5_000)),
        Err(Error::NoResolver)
    );
}

// ----- route change ----------------------------------------------------------------------------

#[test]
fn route_change_full_flow_and_boundary() {
    let s = Setup::new();
    let id = s.funded();
    let new_payout = Address::generate(&s.env);
    s.lr().propose_route(&id, &new_payout);
    assert_eq!(flat(s.lr().try_apply_route(&id)), Err(Error::WrongStatus));
    s.lr().confirm_route(&id, &new_payout);
    let effective = START + ROUTE_DELAY;
    assert_eq!(s.deal(id).pending_payout_at, Some(effective));

    // A payment while the change is pending still goes to the current address.
    s.lr().approve(&id, &0);
    s.jump(RELEASE_DELAY);
    s.lr().release(&id, &0);
    assert!(s.balance(&s.payout) > 0);
    assert_eq!(s.balance(&new_payout), 0);

    s.set_time(effective - 1);
    assert_eq!(flat(s.lr().try_apply_route(&id)), Err(Error::TooEarly));
    s.set_time(effective);
    s.lr().apply_route(&id);
    let d = s.deal(id);
    assert_eq!(d.payout, new_payout);
    assert_eq!(d.pending_payout, None);

    s.lr().approve(&id, &1);
    s.jump(RELEASE_DELAY);
    s.lr().release(&id, &1);
    assert_eq!(s.balance(&new_payout), STAGE_AMOUNT - STAGE_AMOUNT / 10);
}

#[test]
fn route_change_failures() {
    let s = Setup::new();
    let open = s.create(&s.terms(1));
    let new_payout = Address::generate(&s.env);
    assert_eq!(
        flat(s.lr().try_propose_route(&open, &new_payout)),
        Err(Error::WrongStatus)
    );

    let id = s.funded();
    assert_eq!(
        flat(s.lr().try_confirm_route(&id, &new_payout)),
        Err(Error::WrongStatus)
    );
    assert_eq!(
        flat(s.lr().try_cancel_route(&id, &s.client)),
        Err(Error::WrongStatus)
    );
    for bad in [&s.payout, &s.client, &s.resolver, &s.contract] {
        assert_eq!(
            flat(s.lr().try_propose_route(&id, bad)),
            Err(Error::InvalidTerms)
        );
    }
    s.lr().propose_route(&id, &new_payout);
    assert_eq!(
        flat(s.lr().try_propose_route(&id, &s.agent)),
        Err(Error::WrongStatus)
    );
    assert_eq!(
        flat(s.lr().try_confirm_route(&id, &s.attacker)),
        Err(Error::RouteMismatch)
    );
    s.lr().confirm_route(&id, &new_payout);
    assert_eq!(
        flat(s.lr().try_confirm_route(&id, &new_payout)),
        Err(Error::WrongStatus)
    );
}

#[test]
fn route_change_cancel_by_either_party() {
    let s = Setup::new();
    let id = s.funded();
    let new_payout = Address::generate(&s.env);
    for canceller in [&s.provider, &s.client] {
        s.lr().propose_route(&id, &new_payout);
        s.lr().confirm_route(&id, &new_payout);
        assert_eq!(
            flat(s.lr().try_cancel_route(&id, &s.attacker)),
            Err(Error::NotAuthorized)
        );
        s.lr().cancel_route(&id, canceller);
        s.jump(ROUTE_DELAY);
        assert_eq!(flat(s.lr().try_apply_route(&id)), Err(Error::WrongStatus));
        assert_eq!(s.deal(id).payout, s.payout);
    }
}

// ----- closing, reads, extend, arithmetic ------------------------------------------------------

#[test]
fn deal_closes_when_every_stage_is_final() {
    let s = Setup::new();
    let id = s.create(&s.terms(2));
    s.fund(id);
    s.lr().refund_stage(&id, &0);
    assert_eq!(s.deal(id).status, DealStatus::Funded);
    s.lr().approve(&id, &1);
    s.jump(RELEASE_DELAY);
    s.lr().release(&id, &1);
    assert_eq!(s.deal(id).status, DealStatus::Closed);
    assert_eq!(s.balance(&s.contract), 0);
    assert_eq!(
        flat(s.lr().try_mark_delivered(&id, &0)),
        Err(Error::WrongStatus)
    );
    assert_eq!(
        flat(s.lr().try_propose_route(&id, &s.agent)),
        Err(Error::WrongStatus)
    );
}

#[test]
fn reads_and_extend() {
    let s = Setup::new();
    assert_eq!(flat(s.lr().try_get_deal(&0)), Err(Error::NotFound));
    assert_eq!(flat(s.lr().try_extend(&0)), Err(Error::NotFound));
    let id = s.funded();
    s.lr().extend(&id);
    assert_eq!(s.deal(id).id, id);
}

#[test]
fn bps_of_is_exact_floor_and_never_overflows() {
    for (amount, bps) in [
        (0, 5_000),
        (1, 9_999),
        (9_999, 1),
        (12_345, 3_333),
        (10_000, 10_000),
    ] {
        assert_eq!(bps_of(amount, bps), amount * bps as i128 / 10_000);
    }
    assert_eq!(bps_of(i128::MAX, 10_000), i128::MAX);
    assert_eq!(bps_of(i128::MAX, 0), 0);
    assert!(bps_of(i128::MAX, 5_000) <= i128::MAX / 2 + 1);
}
