//! Shared test setup. Times are in seconds, matching `env.ledger().timestamp()`.

extern crate std;

mod authority;
mod cancel;
mod properties;
mod scenarios;
mod unit;

use crate::{Deal, DealTerms, Error, LockedRouteClient, StageTerms};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Env, Vec,
};

pub const START: u64 = 1_800_000_000;
pub const RELEASE_DELAY: u64 = 3_600;
pub const SILENCE: u64 = 7 * 86_400;
pub const ROUTE_DELAY: u64 = 2 * 86_400;
pub const DELIVER_WITHIN: u64 = 30 * 86_400;
pub const FUND_WINDOW: u64 = 14 * 86_400;
pub const AGENT_BPS: u32 = 1_000;
/// Share of an undelivered stage the client gets back on cancelling: 75%.
pub const CANCEL_BPS: u32 = 7_500;
pub const STAGE_AMOUNT: i128 = 10_000_000_000;
pub const CLIENT_START_BALANCE: i128 = 10_000_000_000_000;

pub struct Setup {
    pub env: Env,
    pub contract: Address,
    pub token: Address,
    pub provider: Address,
    pub payout: Address,
    pub client: Address,
    pub agent: Address,
    pub resolver: Address,
    pub attacker: Address,
    pub bystander: Address,
}

impl Setup {
    pub fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(START);

        let contract = env.register(crate::LockedRoute, ());
        let issuer = Address::generate(&env);
        let token = env.register_stellar_asset_contract_v2(issuer).address();

        let s = Setup {
            contract,
            token,
            provider: Address::generate(&env),
            payout: Address::generate(&env),
            client: Address::generate(&env),
            agent: Address::generate(&env),
            resolver: Address::generate(&env),
            attacker: Address::generate(&env),
            bystander: Address::generate(&env),
            env,
        };
        s.mint(&s.client, CLIENT_START_BALANCE);
        s
    }

    pub fn lr(&self) -> LockedRouteClient<'_> {
        LockedRouteClient::new(&self.env, &self.contract)
    }

    pub fn tok(&self) -> TokenClient<'_> {
        TokenClient::new(&self.env, &self.token)
    }

    pub fn mint(&self, to: &Address, amount: i128) {
        StellarAssetClient::new(&self.env, &self.token).mint(to, &amount);
    }

    pub fn balance(&self, who: &Address) -> i128 {
        self.tok().balance(who)
    }

    pub fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }

    pub fn jump(&self, seconds: u64) {
        self.env.ledger().set_timestamp(self.now() + seconds);
    }

    pub fn set_time(&self, t: u64) {
        self.env.ledger().set_timestamp(t);
    }

    /// Three stages, agent at 10%, resolver named, client fixed in advance.
    pub fn terms(&self, stages: u32) -> DealTerms {
        let mut list = Vec::new(&self.env);
        for _ in 0..stages {
            list.push_back(StageTerms {
                amount: STAGE_AMOUNT,
                deliver_within: DELIVER_WITHIN,
                cancel_refund_bps: CANCEL_BPS,
            });
        }
        DealTerms {
            payout: self.payout.clone(),
            client: Some(self.client.clone()),
            agent: Some(self.agent.clone()),
            agent_bps: AGENT_BPS,
            resolver: Some(self.resolver.clone()),
            token: self.token.clone(),
            stages: list,
            release_delay: RELEASE_DELAY,
            silence_window: SILENCE,
            route_change_delay: ROUTE_DELAY,
            fund_by: self.now() + FUND_WINDOW,
        }
    }

    pub fn create(&self, terms: &DealTerms) -> u64 {
        self.lr().create_deal(&self.provider, terms)
    }

    pub fn try_create(&self, terms: &DealTerms) -> Result<u64, Error> {
        flat(self.lr().try_create_deal(&self.provider, terms))
    }

    pub fn fund(&self, id: u64) {
        let deal = self.deal(id);
        self.lr().fund(&id, &self.client, &deal.payout, &deal.total);
    }

    /// A funded three-stage deal, the starting point of most tests.
    pub fn funded(&self) -> u64 {
        let id = self.create(&self.terms(3));
        self.fund(id);
        id
    }

    pub fn deal(&self, id: u64) -> Deal {
        self.lr().get_deal(&id)
    }

    pub fn single_stage(&self, amount: i128) -> DealTerms {
        let mut t = self.terms(1);
        t.stages = vec![
            &self.env,
            StageTerms {
                amount,
                deliver_within: DELIVER_WITHIN,
                cancel_refund_bps: CANCEL_BPS,
            },
        ];
        t
    }
}

/// Flattens the nested result of a generated `try_` call into the contract
/// error, so tests can assert the exact code.
pub fn flat<T, E1, E2: core::fmt::Debug>(
    r: Result<Result<T, E1>, Result<Error, E2>>,
) -> Result<T, Error> {
    match r {
        Ok(Ok(v)) => Ok(v),
        Ok(Err(_)) => panic!("return value did not convert"),
        Err(Ok(e)) => Err(e),
        Err(Err(e)) => panic!("host error, not a contract error: {e:?}"),
    }
}

/// True when a `try_` call failed for any reason, including a missing
/// signature, which the host reports as its own error rather than ours.
pub fn failed<T, E1, E2>(r: Result<Result<T, E1>, Result<Error, E2>>) -> bool {
    !matches!(r, Ok(Ok(_)))
}
