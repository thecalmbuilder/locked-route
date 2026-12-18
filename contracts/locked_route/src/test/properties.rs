//! Property tests. Each case builds two funded deals in the same token, then
//! runs a random sequence of calls from random actors, two of whom hold no
//! role, with random time jumps. Each call carries only the acting account's
//! signature. After every step the test checks:
//!
//! - I1 Exits: only each deal's client, agent and (current or former) payout
//!   addresses ever hold tokens besides the contract. The attackers, the
//!   provider and the resolver stay at zero, and no token leaves the tracked set.
//! - I2 Conservation: per deal, paid out + refunded + still held = funded.
//! - I3 Solvency: the contract holds exactly what the open stages add up to.
//! - I4 Route: the payout address changes only through apply_route, after a
//!   proposal, a matching confirmation and the full wait, with no cancel.
//! - I5 Timing: every release and stranger refund happened no earlier than
//!   its rule allows, and a client cancellation charged no fee on a stage
//!   whose delivery deadline had passed.
//!
//! A client cancellation must also settle exactly the stages that were still
//! pending, each at the rate fixed for it, and leave every other stage alone.
//!
//! The number of cases comes from PROPTEST_CASES (CI runs several thousand).

use super::*;
use crate::{DealStatus, StageStatus, BPS_DENOMINATOR};
use proptest::prelude::*;
use soroban_sdk::{
    testutils::{MockAuth, MockAuthInvoke},
    IntoVal, Val,
};

const RELEASE: u64 = 100;
const SILENT: u64 = 300;
const ROUTE: u64 = 200;
const MINTED: i128 = 1_000_000_000_000_000;

#[derive(Debug, Clone)]
struct Step {
    /// When true the call comes from the role that may make it; otherwise
    /// from a random actor, attackers included. Mostly-honest sequences are
    /// what move deals far enough to reach payouts, splits and route changes.
    honest: bool,
    actor: usize,
    op: u8,
    deal: usize,
    stage: u32,
    bps: u32,
    pick: usize,
    jump: u64,
}

/// Operation codes, weighted so that the common flow steps and time jumps
/// come up more often than rare actions such as cancelling a route change.
const OPS: [u8; 25] = [
    0, 0, 1, 1, 2, 3, 3, 3, 4, 5, 6, 7, 7, 8, 9, 9, 10, 10, 11, 12, 12, 13, 13, 13, 14,
];

fn step() -> impl Strategy<Value = Step> {
    let jump = prop_oneof![
        Just(0u64),
        Just(1),
        Just(RELEASE - 1),
        Just(RELEASE),
        Just(ROUTE),
        Just(SILENT),
        0u64..1_500,
    ];
    (
        prop::bool::weighted(0.75),
        0usize..6,
        prop::sample::select(OPS.to_vec()),
        0usize..2,
        0u32..4,
        0u32..=10_000,
        0usize..2,
        jump,
    )
        .prop_map(|(honest, actor, op, deal, stage, bps, pick, jump)| Step {
            honest,
            actor,
            op,
            deal,
            stage,
            bps,
            pick,
            jump,
        })
}

#[derive(Debug, Clone)]
struct Plan {
    amounts: [std::vec::Vec<i128>; 2],
    deliver: [std::vec::Vec<u64>; 2],
    cancel: [std::vec::Vec<u32>; 2],
    agent_bps: [u32; 2],
}

fn plan() -> impl Strategy<Value = Plan> {
    let stages = || {
        prop::collection::vec(
            (
                1i128..1_000_000_000_000,
                200u64..5_000,
                0u32..=BPS_DENOMINATOR,
            ),
            1..4,
        )
    };
    (stages(), stages(), 0u32..=5_000, 0u32..=5_000).prop_map(|(a, b, x, y)| Plan {
        amounts: [
            a.iter().map(|p| p.0).collect(),
            b.iter().map(|p| p.0).collect(),
        ],
        deliver: [
            a.iter().map(|p| p.1).collect(),
            b.iter().map(|p| p.1).collect(),
        ],
        cancel: [
            a.iter().map(|p| p.2).collect(),
            b.iter().map(|p| p.2).collect(),
        ],
        agent_bps: [x, y],
    })
}

/// Per-deal accounts and the route model used to check I4.
struct Side {
    id: u64,
    client: Address,
    agent: Address,
    candidates: [Address; 2],
    payouts_ever: std::vec::Vec<Address>,
    /// (new payout, effective time once confirmed), as the model expects it.
    route: Option<(Address, Option<u64>)>,
    total: i128,
}

struct World {
    s: Setup,
    sides: [Side; 2],
    actors: [Address; 6],
}

impl World {
    fn new(p: &Plan) -> Self {
        let s = Setup::new();
        let attacker2 = Address::generate(&s.env);
        let mut sides = std::vec::Vec::new();
        for d in 0..2 {
            let client = Address::generate(&s.env);
            let payout = Address::generate(&s.env);
            let agent = Address::generate(&s.env);
            s.mint(&client, MINTED);
            let mut t = s.terms(1);
            let mut stages = Vec::new(&s.env);
            for ((a, w), r) in p.amounts[d].iter().zip(&p.deliver[d]).zip(&p.cancel[d]) {
                stages.push_back(StageTerms {
                    amount: *a,
                    deliver_within: *w,
                    cancel_refund_bps: *r,
                });
            }
            t.stages = stages;
            t.client = Some(client.clone());
            t.payout = payout.clone();
            t.agent = Some(agent.clone());
            t.agent_bps = p.agent_bps[d];
            t.release_delay = RELEASE;
            t.silence_window = SILENT;
            t.route_change_delay = ROUTE;
            let id = s.create(&t);
            let total = s.deal(id).total;
            s.lr().fund(&id, &client, &payout, &total);
            sides.push(Side {
                id,
                client,
                agent,
                candidates: [Address::generate(&s.env), Address::generate(&s.env)],
                payouts_ever: std::vec![payout],
                route: None,
                total,
            });
        }
        let sides: [Side; 2] = sides.try_into().ok().unwrap();
        let actors = [
            sides[0].client.clone(),
            sides[1].client.clone(),
            s.provider.clone(),
            s.resolver.clone(),
            s.attacker.clone(),
            attacker2,
        ];
        World { s, sides, actors }
    }

    /// Lets only `who` sign the next call, for exactly these arguments.
    fn sign_as(&self, who: &Address, fn_name: &str, args: soroban_sdk::Vec<Val>) {
        self.s.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke {
                contract: &self.s.contract,
                fn_name,
                args,
                sub_invokes: &[],
            },
        }]);
    }

    /// The account that is allowed to make this call.
    fn role_for(&self, st: &Step, deal: &crate::Deal) -> Address {
        let client = self.sides[st.deal].client.clone();
        let provider = self.s.provider.clone();
        let either = if st.pick == 0 {
            client.clone()
        } else {
            provider.clone()
        };
        match st.op {
            0 | 5 | 9 => provider,
            1 | 2 | 10 | 14 => client,
            6 | 11 => either,
            7 => match deal.stages.get(st.stage).and_then(|x| x.offer_by) {
                Some(by) if by == client => provider,
                Some(_) => client,
                None => either,
            },
            8 => self.s.resolver.clone(),
            _ => self.actors[st.actor].clone(),
        }
    }

    fn run(&mut self, st: &Step) {
        let s = &self.s;
        let env = &s.env;
        let lr = s.lr();
        let side = &self.sides[st.deal];
        let id = side.id;
        let stage = st.stage;
        let before = s.deal(id);
        let now = s.now();
        let who = if st.honest {
            self.role_for(st, &before)
        } else {
            self.actors[st.actor].clone()
        };

        let ok = match st.op {
            0 => {
                self.sign_as(&who, "mark_delivered", (id, stage).into_val(env));
                !failed(lr.try_mark_delivered(&id, &stage))
            }
            1 => {
                self.sign_as(&who, "approve", (id, stage).into_val(env));
                !failed(lr.try_approve(&id, &stage))
            }
            2 => {
                self.sign_as(&who, "freeze", (id, stage).into_val(env));
                !failed(lr.try_freeze(&id, &stage))
            }
            3 => {
                self.sign_as(&who, "release", (id, stage).into_val(env));
                let ok = !failed(lr.try_release(&id, &stage));
                if ok {
                    // I5: the provider is paid only once its waiting time is over.
                    let prev = before.stages.get(stage).unwrap().status;
                    match prev {
                        StageStatus::Approved(at) => assert!(now >= at),
                        StageStatus::Delivered(at) => assert!(now >= at + SILENT),
                        other => panic!("released from {other:?}"),
                    }
                }
                ok
            }
            4 => {
                self.sign_as(&who, "claim_refund", (id, stage).into_val(env));
                let ok = !failed(lr.try_claim_refund(&id, &stage));
                if ok {
                    // I5: a stranger refunds only after the delivery deadline.
                    let st = before.stages.get(stage).unwrap();
                    assert_eq!(st.status, StageStatus::Pending);
                    assert!(now > before.funded_at.unwrap() + st.deliver_within);
                }
                ok
            }
            5 => {
                self.sign_as(&who, "refund_stage", (id, stage).into_val(env));
                !failed(lr.try_refund_stage(&id, &stage))
            }
            6 => {
                self.sign_as(
                    &who,
                    "offer_settlement",
                    (id, stage, who.clone(), st.bps).into_val(env),
                );
                !failed(lr.try_offer_settlement(&id, &stage, &who, &st.bps))
            }
            7 => {
                // Accept the standing offer when there is one, so splits happen.
                let bps = match before.stages.get(stage) {
                    Some(x) if x.offer_by.is_some() => x.offer_bps,
                    _ => st.bps,
                };
                self.sign_as(
                    &who,
                    "accept_settlement",
                    (id, stage, who.clone(), bps).into_val(env),
                );
                !failed(lr.try_accept_settlement(&id, &stage, &who, &bps))
            }
            8 => {
                self.sign_as(&who, "resolve", (id, stage, st.bps).into_val(env));
                !failed(lr.try_resolve(&id, &stage, &st.bps))
            }
            9 => {
                let to = side.candidates[st.pick].clone();
                self.sign_as(&who, "propose_route", (id, to.clone()).into_val(env));
                let ok = !failed(lr.try_propose_route(&id, &to));
                if ok {
                    assert_eq!(who, s.provider, "only the provider proposes");
                    self.sides[st.deal].route = Some((to, None));
                }
                ok
            }
            10 => {
                let to = side.candidates[st.pick].clone();
                self.sign_as(&who, "confirm_route", (id, to.clone()).into_val(env));
                let ok = !failed(lr.try_confirm_route(&id, &to));
                if ok {
                    assert_eq!(
                        Some(&who),
                        before.client.as_ref(),
                        "only the client confirms"
                    );
                    let model = self.sides[st.deal].route.as_mut().unwrap();
                    assert_eq!(model.0, to);
                    assert!(model.1.is_none());
                    model.1 = Some(now + ROUTE);
                }
                ok
            }
            11 => {
                self.sign_as(&who, "cancel_route", (id, who.clone()).into_val(env));
                let ok = !failed(lr.try_cancel_route(&id, &who));
                if ok {
                    self.sides[st.deal].route = None;
                }
                ok
            }
            12 => {
                self.sign_as(&who, "apply_route", (id,).into_val(env));
                let ok = !failed(lr.try_apply_route(&id));
                if ok {
                    // I4: applied only after a confirmed proposal and the full wait.
                    let (to, at) = self.sides[st.deal].route.take().expect("no proposal");
                    assert!(now >= at.expect("not confirmed"));
                    self.sides[st.deal].payouts_ever.push(to);
                }
                ok
            }
            14 => {
                self.sign_as(&who, "cancel_deal", (id,).into_val(env));
                let ok = !failed(lr.try_cancel_deal(&id));
                if ok {
                    assert_eq!(
                        Some(&who),
                        before.client.as_ref(),
                        "only the client cancels"
                    );
                    let after = s.deal(id);
                    for (b, a) in before.stages.iter().zip(after.stages.iter()) {
                        if b.status != StageStatus::Pending {
                            assert_eq!(a.status, b.status, "cancel touched a settled stage");
                            continue;
                        }
                        // I5: no fee once the provider has missed the deadline.
                        if now > before.funded_at.unwrap() + b.deliver_within {
                            assert_eq!(a.status, StageStatus::Refunded);
                        } else {
                            let fee = BPS_DENOMINATOR - b.cancel_refund_bps;
                            assert_eq!(a.status, StageStatus::Split(fee));
                        }
                    }
                }
                ok
            }
            _ => {
                s.jump(st.jump);
                true
            }
        };
        s.env.mock_all_auths();
        let _ = ok;

        // A closed deal drops any pending change.
        for side in self.sides.iter_mut() {
            if s.deal(side.id).status == DealStatus::Closed {
                side.route = None;
            }
        }
    }

    fn held(&self, side: &Side) -> i128 {
        self.s
            .deal(side.id)
            .stages
            .iter()
            .filter(|st| !st.status.is_final())
            .map(|st| st.amount)
            .sum()
    }

    fn check(&self) {
        let s = &self.s;
        // The shared setup also mints to its own unused client account.
        let mut tracked = s.balance(&s.contract) + s.balance(&s.client);
        let mut held_all = 0;

        for side in &self.sides {
            let deal = s.deal(side.id);
            // I4: the stored payout is the last one the model allowed.
            assert_eq!(&deal.payout, side.payouts_ever.last().unwrap());

            // I2: conservation per deal.
            let client_back = s.balance(&side.client) - (MINTED - side.total);
            let to_provider: i128 = side.payouts_ever.iter().map(|p| s.balance(p)).sum::<i128>()
                + s.balance(&side.agent);
            let held = self.held(side);
            assert_eq!(client_back + to_provider + held, side.total, "conservation");
            assert!(client_back >= 0 && to_provider >= 0);

            tracked += s.balance(&side.client) + to_provider;
            for c in &side.candidates {
                if !side.payouts_ever.contains(c) {
                    assert_eq!(s.balance(c), 0, "unused candidate was paid");
                }
            }
            held_all += held;
        }

        // I3: solvency, in fact exact backing.
        assert_eq!(s.balance(&s.contract), held_all, "solvency");

        // I1: no role-less account gains, and nothing left the tracked set.
        for outsider in [&s.provider, &s.resolver, &self.actors[4], &self.actors[5]] {
            assert_eq!(s.balance(outsider), 0, "outsider was paid");
        }
        assert_eq!(
            tracked,
            2 * MINTED + CLIENT_START_BALANCE,
            "tokens left the tracked accounts"
        );
    }
}

proptest! {
    #![proptest_config(ProptestConfig::default())]

    #[test]
    fn invariants_hold_for_random_call_sequences(
        p in plan(),
        steps in prop::collection::vec(step(), 1..80),
    ) {
        let mut w = World::new(&p);
        w.check();
        for st in &steps {
            w.run(st);
            w.check();
        }
    }
}
