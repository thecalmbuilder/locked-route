//! Authority matrix (invariant I6). For every function this checks two things
//! on the same deal state:
//!
//! 1. With no signatures at all, a signed function fails and an open one works.
//! 2. With signatures mocked, the host records exactly one required signer, and
//!    it is the role from the spec. So no other address, an attacker's included,
//!    can stand in for that role.
//!
//! Functions that take the acting party as an argument (`by`, `client`) are
//! also called with an address that holds no role, and must return
//! `NotAuthorized`.

use super::*;
use soroban_sdk::{
    testutils::{MockAuth, MockAuthInvoke},
    IntoVal,
};

/// Runs `call` without signatures. If that fails, runs it again with mocked
/// signatures and returns the addresses the host required. An empty result
/// means the call worked with no signature at all.
fn signers(s: &Setup, call: impl Fn() -> bool) -> std::vec::Vec<Address> {
    s.env.set_auths(&[]);
    let unsigned_ok = call();
    s.env.mock_all_auths();
    if unsigned_ok {
        return std::vec::Vec::new();
    }
    assert!(call(), "call must succeed when its signer signs");
    let required: std::vec::Vec<Address> = s.env.auths().into_iter().map(|(a, _)| a).collect();
    assert!(
        !required.is_empty(),
        "a call that failed unsigned must name a signer"
    );
    required
}

fn only(a: &Address) -> std::vec::Vec<Address> {
    std::vec![a.clone()]
}

fn ok<T, E1, E2>(r: Result<Result<T, E1>, Result<Error, E2>>) -> bool {
    !failed(r)
}

#[test]
fn creation_and_funding_signers() {
    let s = Setup::new();
    let t = s.terms(2);
    assert_eq!(
        signers(&s, || ok(s.lr().try_create_deal(&s.provider, &t))),
        only(&s.provider)
    );

    let id = s.create(&s.terms(1));
    assert_eq!(
        signers(&s, || ok(s.lr().try_cancel_unfunded(&id))),
        only(&s.provider)
    );

    let id = s.create(&s.terms(1));
    assert_eq!(
        signers(&s, || ok(s.lr().try_fund(
            &id,
            &s.client,
            &s.payout,
            &STAGE_AMOUNT
        ))),
        only(&s.client)
    );
}

#[test]
fn stage_flow_signers() {
    let s = Setup::new();
    let id = s.funded();
    assert_eq!(
        signers(&s, || ok(s.lr().try_mark_delivered(&id, &0))),
        only(&s.provider)
    );
    assert_eq!(
        signers(&s, || ok(s.lr().try_freeze(&id, &0))),
        only(&s.client)
    );
    assert_eq!(
        signers(&s, || ok(s.lr().try_approve(&id, &1))),
        only(&s.client)
    );
    assert_eq!(
        signers(&s, || ok(s.lr().try_refund_stage(&id, &2))),
        only(&s.provider)
    );

    s.jump(RELEASE_DELAY);
    assert!(signers(&s, || ok(s.lr().try_release(&id, &1))).is_empty());
}

#[test]
fn open_functions_need_no_signer() {
    let s = Setup::new();
    let id = s.funded();
    s.jump(DELIVER_WITHIN + 1);
    assert!(signers(&s, || ok(s.lr().try_claim_refund(&id, &0))).is_empty());
    assert!(signers(&s, || ok(s.lr().try_extend(&id))).is_empty());

    let new_payout = Address::generate(&s.env);
    s.lr().propose_route(&id, &new_payout);
    s.lr().confirm_route(&id, &new_payout);
    s.jump(ROUTE_DELAY);
    assert!(signers(&s, || ok(s.lr().try_apply_route(&id))).is_empty());
}

#[test]
fn settlement_signers() {
    let s = Setup::new();
    let id = s.funded();
    assert_eq!(
        signers(&s, || ok(s.lr().try_offer_settlement(
            &id,
            &0,
            &s.provider,
            &4_000
        ))),
        only(&s.provider)
    );
    assert_eq!(
        signers(&s, || ok(s
            .lr()
            .try_accept_settlement(&id, &0, &s.client, &4_000))),
        only(&s.client)
    );

    s.lr().mark_delivered(&id, &1);
    s.lr().freeze(&id, &1);
    assert_eq!(
        signers(&s, || ok(s.lr().try_resolve(&id, &1, &6_000))),
        only(&s.resolver)
    );
}

#[test]
fn route_signers() {
    let s = Setup::new();
    let id = s.funded();
    let new_payout = Address::generate(&s.env);
    assert_eq!(
        signers(&s, || ok(s.lr().try_propose_route(&id, &new_payout))),
        only(&s.provider)
    );
    assert_eq!(
        signers(&s, || ok(s.lr().try_confirm_route(&id, &new_payout))),
        only(&s.client)
    );
    assert_eq!(
        signers(&s, || ok(s.lr().try_cancel_route(&id, &s.client))),
        only(&s.client)
    );
}

#[test]
fn party_arguments_reject_outsiders() {
    let s = Setup::new();
    let id = s.funded();
    for outsider in [&s.attacker, &s.resolver, &s.agent, &s.payout] {
        assert_eq!(
            flat(s.lr().try_offer_settlement(&id, &0, outsider, &5_000)),
            Err(Error::NotAuthorized)
        );
    }
    s.lr().offer_settlement(&id, &0, &s.client, &5_000);
    assert_eq!(
        flat(s.lr().try_accept_settlement(&id, &0, &s.attacker, &5_000)),
        Err(Error::NotAuthorized)
    );
    s.lr().propose_route(&id, &s.bystander);
    assert_eq!(
        flat(s.lr().try_cancel_route(&id, &s.resolver)),
        Err(Error::NotAuthorized)
    );
}

/// The attacker signs a route proposal with their own key. The call still
/// needs the provider's signature, so it fails.
#[test]
fn attacker_signature_cannot_stand_in_for_provider() {
    let s = Setup::new();
    let id = s.funded();
    s.env.mock_auths(&[MockAuth {
        address: &s.attacker,
        invoke: &MockAuthInvoke {
            contract: &s.contract,
            fn_name: "propose_route",
            args: (id, s.attacker.clone()).into_val(&s.env),
            sub_invokes: &[],
        },
    }]);
    assert!(failed(s.lr().try_propose_route(&id, &s.attacker)));
    s.env.mock_all_auths();
    assert_eq!(s.deal(id).pending_payout, None);
}

#[test]
fn cancel_deal_signer() {
    let s = Setup::new();
    let id = s.funded();
    assert_eq!(
        signers(&s, || ok(s.lr().try_cancel_deal(&id))),
        only(&s.client)
    );
}
