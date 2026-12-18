//! Locked Route: an escrow for staged service deposits in which the money can
//! only ever leave to three addresses fixed in advance: the client (refunds),
//! the provider's payout address, and an optional agent (a fixed commission).
//!
//! There is no admin, no owner, no upgrade path and no fee. Every function
//! either needs the signature of the role that owns the decision, or is open to
//! anyone but only does what the deal's own clock already allows.
#![no_std]

mod errors;
mod events;
mod types;

#[cfg(test)]
mod test;

pub use errors::Error;
pub use types::{DataKey, Deal, DealStatus, DealTerms, Stage, StageStatus, StageTerms};

use soroban_sdk::{contract, contractimpl, token, Address, Env, Vec};

pub const MAX_STAGES: u32 = 12;
pub const MAX_AGENT_BPS: u32 = 5_000;
pub const BPS_DENOMINATOR: u32 = 10_000;
/// Upper bound for every waiting period and deadline: one year in seconds.
pub const MAX_DURATION: u64 = 365 * 24 * 60 * 60;
/// About seven days of ledgers at five seconds each. A deal entry is extended
/// back to the maximum lifetime once it has used up this much of it, so busy
/// deals do not pay rent on every call.
const TTL_EXTEND_MARGIN: u32 = 7 * 24 * 60 * 60 / 5;

#[contract]
pub struct LockedRoute;

#[contractimpl]
impl LockedRoute {
    // ----- Creation and funding -------------------------------------------------

    /// Stores a new deal as Open. The provider signs, and fixes every term.
    pub fn create_deal(env: Env, provider: Address, terms: DealTerms) -> Result<u64, Error> {
        provider.require_auth();
        let total = validate_terms(&env, &provider, &terms)?;

        let id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::DealCount)
            .unwrap_or(0);
        let next = id.checked_add(1).ok_or(Error::Overflow)?;
        env.storage().instance().set(&DataKey::DealCount, &next);

        let mut stages = Vec::new(&env);
        for st in terms.stages.iter() {
            stages.push_back(Stage {
                amount: st.amount,
                deliver_within: st.deliver_within,
                cancel_refund_bps: st.cancel_refund_bps,
                status: StageStatus::Pending,
                offer_by: None,
                offer_bps: 0,
            });
        }

        let deal = Deal {
            id,
            provider: provider.clone(),
            payout: terms.payout.clone(),
            client: terms.client,
            agent: terms.agent,
            agent_bps: terms.agent_bps,
            resolver: terms.resolver,
            token: terms.token.clone(),
            total,
            stages,
            release_delay: terms.release_delay,
            silence_window: terms.silence_window,
            route_change_delay: terms.route_change_delay,
            fund_by: terms.fund_by,
            funded_at: None,
            pending_payout: None,
            pending_payout_at: None,
            status: DealStatus::Open,
        };
        save(&env, &deal);

        events::DealCreated {
            deal_id: id,
            provider,
            payout: terms.payout,
            token: terms.token,
            total,
        }
        .publish(&env);
        Ok(id)
    }

    /// Withdraws a deal nobody has funded yet.
    pub fn cancel_unfunded(env: Env, id: u64) -> Result<(), Error> {
        let mut deal = load(&env, id)?;
        deal.provider.require_auth();
        if deal.status != DealStatus::Open {
            return Err(Error::WrongStatus);
        }
        deal.status = DealStatus::Cancelled;
        save(&env, &deal);
        events::DealCancelled { deal_id: id }.publish(&env);
        Ok(())
    }

    /// Moves the full deposit from the client into the contract.
    ///
    /// The client names the payout address and the total they expect. Their
    /// wallet shows these arguments, so the signature covers exactly what the
    /// client saw, even if the website that built the transaction was altered.
    pub fn fund(
        env: Env,
        id: u64,
        client: Address,
        expected_payout: Address,
        expected_total: i128,
    ) -> Result<(), Error> {
        client.require_auth();
        let mut deal = load(&env, id)?;
        if deal.status != DealStatus::Open {
            return Err(Error::WrongStatus);
        }
        let now = env.ledger().timestamp();
        if now > deal.fund_by {
            return Err(Error::TooLate);
        }
        match &deal.client {
            Some(named) if *named != client => return Err(Error::NotAuthorized),
            Some(_) => {}
            // An open deal: the funder becomes the client, so the funder must
            // not already hold another role in it.
            None => {
                if !client_is_distinct(&env, &deal, &client) {
                    return Err(Error::NotAuthorized);
                }
            }
        }
        if expected_payout != deal.payout {
            return Err(Error::RouteMismatch);
        }
        if expected_total != deal.total {
            return Err(Error::AmountMismatch);
        }

        deal.client = Some(client.clone());
        deal.funded_at = Some(now);
        deal.status = DealStatus::Funded;
        save(&env, &deal);

        // A token that takes a fee on transfer would leave the contract short
        // of what it owes, so the deposit must arrive in full.
        let token = token::TokenClient::new(&env, &deal.token);
        let this = env.current_contract_address();
        let before = token.balance(&this);
        token.transfer(&client, &this, &deal.total);
        let after = token.balance(&this);
        if after.checked_sub(before) != Some(deal.total) {
            return Err(Error::AmountMismatch);
        }

        events::DealFunded {
            deal_id: id,
            client,
            total: deal.total,
        }
        .publish(&env);
        Ok(())
    }

    // ----- Stage flow ------------------------------------------------------------

    /// The provider says a stage is delivered. Starts the silence window.
    pub fn mark_delivered(env: Env, id: u64, stage: u32) -> Result<(), Error> {
        let mut deal = load_funded(&env, id)?;
        deal.provider.require_auth();
        let mut st = get_stage(&deal, stage)?;
        if st.status != StageStatus::Pending {
            return Err(Error::WrongStatus);
        }
        let now = env.ledger().timestamp();
        if now > deadline(&deal, &st)? {
            return Err(Error::TooLate);
        }
        st.status = StageStatus::Delivered(now);
        deal.stages.set(stage, st);
        save(&env, &deal);
        events::Delivered { deal_id: id, stage }.publish(&env);
        Ok(())
    }

    /// The client approves a stage. Payment can be released after the release
    /// delay, during which the client can still freeze it.
    pub fn approve(env: Env, id: u64, stage: u32) -> Result<(), Error> {
        let mut deal = load_funded(&env, id)?;
        client_of(&deal)?.require_auth();
        let mut st = get_stage(&deal, stage)?;
        if !matches!(st.status, StageStatus::Pending | StageStatus::Delivered(_)) {
            return Err(Error::WrongStatus);
        }
        let release_at = env
            .ledger()
            .timestamp()
            .checked_add(deal.release_delay)
            .ok_or(Error::Overflow)?;
        st.status = StageStatus::Approved(release_at);
        deal.stages.set(stage, st);
        save(&env, &deal);
        events::Approved {
            deal_id: id,
            stage,
            release_at,
        }
        .publish(&env);
        Ok(())
    }

    /// The client stops a delivered or approved stage from being released.
    /// A frozen stage ends only in a split, by agreement or by the resolver,
    /// or in a refund the provider grants.
    pub fn freeze(env: Env, id: u64, stage: u32) -> Result<(), Error> {
        let mut deal = load_funded(&env, id)?;
        client_of(&deal)?.require_auth();
        let mut st = get_stage(&deal, stage)?;
        if !matches!(
            st.status,
            StageStatus::Delivered(_) | StageStatus::Approved(_)
        ) {
            return Err(Error::WrongStatus);
        }
        st.status = StageStatus::Disputed;
        deal.stages.set(stage, st);
        save(&env, &deal);
        events::Frozen { deal_id: id, stage }.publish(&env);
        Ok(())
    }

    /// Pays a stage to the provider side once its waiting time is over.
    /// Open to anyone, so a provider is not stuck waiting on a silent client.
    pub fn release(env: Env, id: u64, stage: u32) -> Result<(), Error> {
        let mut deal = load_funded(&env, id)?;
        let mut st = get_stage(&deal, stage)?;
        let now = env.ledger().timestamp();
        let ready_at = match st.status {
            StageStatus::Approved(release_at) => release_at,
            StageStatus::Delivered(at) => {
                at.checked_add(deal.silence_window).ok_or(Error::Overflow)?
            }
            _ => return Err(Error::WrongStatus),
        };
        if now < ready_at {
            return Err(Error::TooEarly);
        }

        let (agent_amount, payout_amount) = provider_shares(&deal, st.amount);
        st.status = StageStatus::Paid;
        clear_offer(&mut st);
        deal.stages.set(stage, st);
        close_if_done(&env, &mut deal);
        save(&env, &deal);

        events::Released {
            deal_id: id,
            stage,
            payout: deal.payout.clone(),
            payout_amount,
            agent_amount,
        }
        .publish(&env);
        pay_provider_side(&env, &deal, payout_amount, agent_amount);
        Ok(())
    }

    /// Refunds a stage whose delivery deadline passed without a delivery claim.
    /// Open to anyone, so a client is not stuck waiting on a silent provider.
    pub fn claim_refund(env: Env, id: u64, stage: u32) -> Result<(), Error> {
        let deal = load_funded(&env, id)?;
        let st = get_stage(&deal, stage)?;
        if st.status != StageStatus::Pending {
            return Err(Error::WrongStatus);
        }
        if env.ledger().timestamp() <= deadline(&deal, &st)? {
            return Err(Error::TooEarly);
        }
        refund(&env, deal, stage, st)
    }

    /// The provider gives a stage's money back to the client.
    pub fn refund_stage(env: Env, id: u64, stage: u32) -> Result<(), Error> {
        let deal = load_funded(&env, id)?;
        deal.provider.require_auth();
        let st = get_stage(&deal, stage)?;
        if st.status.is_final() {
            return Err(Error::WrongStatus);
        }
        refund(&env, deal, stage, st)
    }

    /// The client ends the deal early. Every stage the provider has not yet
    /// delivered is settled at once: the client gets back the share fixed for
    /// it at creation and the provider side keeps the rest as a cancellation
    /// fee. A stage whose delivery deadline has passed goes back to the client
    /// in full, as `claim_refund` would. Delivered, approved and frozen stages
    /// are not touched and follow their own rules.
    pub fn cancel_deal(env: Env, id: u64) -> Result<(), Error> {
        let deal = load_funded(&env, id)?;
        client_of(&deal)?.require_auth();
        if !deal
            .stages
            .iter()
            .any(|st| st.status == StageStatus::Pending)
        {
            return Err(Error::WrongStatus);
        }

        let now = env.ledger().timestamp();
        let mut settled: u32 = 0;
        for stage in 0..deal.stages.len() {
            // Each settlement saves the deal, so read it fresh every time.
            let deal = load(&env, id)?;
            let st = get_stage(&deal, stage)?;
            if st.status != StageStatus::Pending {
                continue;
            }
            if now > deadline(&deal, &st)? {
                refund(&env, deal, stage, st)?;
            } else {
                let fee_bps = BPS_DENOMINATOR - st.cancel_refund_bps;
                split(&env, deal, stage, st, fee_bps)?;
            }
            settled += 1;
        }

        events::ClientCancelled {
            deal_id: id,
            stages: settled,
        }
        .publish(&env);
        Ok(())
    }

    // ----- Settlement and disputes -------------------------------------------------

    /// The client or the provider proposes how to split a stage. The other
    /// party settles it by accepting the same split. A new offer replaces the
    /// previous one.
    pub fn offer_settlement(
        env: Env,
        id: u64,
        stage: u32,
        by: Address,
        provider_bps: u32,
    ) -> Result<(), Error> {
        by.require_auth();
        let mut deal = load_funded(&env, id)?;
        if !is_party(&deal, &by) {
            return Err(Error::NotAuthorized);
        }
        if provider_bps > BPS_DENOMINATOR {
            return Err(Error::InvalidTerms);
        }
        let mut st = get_stage(&deal, stage)?;
        if st.status.is_final() {
            return Err(Error::WrongStatus);
        }
        st.offer_by = Some(by.clone());
        st.offer_bps = provider_bps;
        deal.stages.set(stage, st);
        save(&env, &deal);
        events::SettlementOffered {
            deal_id: id,
            stage,
            by,
            provider_bps,
        }
        .publish(&env);
        Ok(())
    }

    /// The other party accepts an offer. `provider_bps` must repeat the offer,
    /// so a signature never accepts a split the signer did not see.
    pub fn accept_settlement(
        env: Env,
        id: u64,
        stage: u32,
        by: Address,
        provider_bps: u32,
    ) -> Result<(), Error> {
        by.require_auth();
        let deal = load_funded(&env, id)?;
        if !is_party(&deal, &by) {
            return Err(Error::NotAuthorized);
        }
        let st = get_stage(&deal, stage)?;
        if st.status.is_final() {
            return Err(Error::WrongStatus);
        }
        let offer_by = st.offer_by.clone().ok_or(Error::OfferMismatch)?;
        if offer_by == by {
            return Err(Error::NotAuthorized);
        }
        if st.offer_bps != provider_bps {
            return Err(Error::OfferMismatch);
        }
        split(&env, deal, stage, st, provider_bps)
    }

    /// The resolver named at creation splits a frozen stage. The resolver can
    /// only divide the money between the deal's own exits, never take it.
    pub fn resolve(env: Env, id: u64, stage: u32, provider_bps: u32) -> Result<(), Error> {
        let deal = load_funded(&env, id)?;
        deal.resolver
            .clone()
            .ok_or(Error::NoResolver)?
            .require_auth();
        if provider_bps > BPS_DENOMINATOR {
            return Err(Error::InvalidTerms);
        }
        let st = get_stage(&deal, stage)?;
        if st.status != StageStatus::Disputed {
            return Err(Error::WrongStatus);
        }
        split(&env, deal, stage, st, provider_bps)
    }

    // ----- Payout address change -------------------------------------------------

    /// Step 1: the provider proposes a new payout address.
    pub fn propose_route(env: Env, id: u64, new_payout: Address) -> Result<(), Error> {
        let mut deal = load_funded(&env, id)?;
        deal.provider.require_auth();
        if deal.pending_payout.is_some() {
            return Err(Error::WrongStatus);
        }
        if new_payout == deal.payout || !payout_is_distinct(&env, &deal, &new_payout) {
            return Err(Error::InvalidTerms);
        }
        deal.pending_payout = Some(new_payout.clone());
        deal.pending_payout_at = None;
        save(&env, &deal);
        events::RouteProposed {
            deal_id: id,
            new_payout,
        }
        .publish(&env);
        Ok(())
    }

    /// Step 2: the client confirms by naming the same address. The waiting
    /// period starts now.
    pub fn confirm_route(env: Env, id: u64, new_payout: Address) -> Result<(), Error> {
        let mut deal = load_funded(&env, id)?;
        client_of(&deal)?.require_auth();
        let proposed = deal.pending_payout.clone().ok_or(Error::WrongStatus)?;
        if deal.pending_payout_at.is_some() {
            return Err(Error::WrongStatus);
        }
        if proposed != new_payout {
            return Err(Error::RouteMismatch);
        }
        let effective_at = env
            .ledger()
            .timestamp()
            .checked_add(deal.route_change_delay)
            .ok_or(Error::Overflow)?;
        deal.pending_payout_at = Some(effective_at);
        save(&env, &deal);
        events::RouteConfirmed {
            deal_id: id,
            new_payout,
            effective_at,
        }
        .publish(&env);
        Ok(())
    }

    /// Either party drops a pending change at any time before it is applied.
    pub fn cancel_route(env: Env, id: u64, by: Address) -> Result<(), Error> {
        by.require_auth();
        let mut deal = load(&env, id)?;
        if !is_party(&deal, &by) {
            return Err(Error::NotAuthorized);
        }
        if deal.pending_payout.is_none() {
            return Err(Error::WrongStatus);
        }
        clear_route(&mut deal);
        save(&env, &deal);
        events::RouteCancelled { deal_id: id, by }.publish(&env);
        Ok(())
    }

    /// Step 3: once the waiting period is over, anyone can apply the change.
    pub fn apply_route(env: Env, id: u64) -> Result<(), Error> {
        let mut deal = load_funded(&env, id)?;
        let new_payout = deal.pending_payout.clone().ok_or(Error::WrongStatus)?;
        let effective_at = deal.pending_payout_at.ok_or(Error::WrongStatus)?;
        if env.ledger().timestamp() < effective_at {
            return Err(Error::TooEarly);
        }
        let old_payout = deal.payout.clone();
        deal.payout = new_payout.clone();
        clear_route(&mut deal);
        save(&env, &deal);
        events::RouteApplied {
            deal_id: id,
            old_payout,
            new_payout,
        }
        .publish(&env);
        Ok(())
    }

    // ----- Read-only and maintenance ---------------------------------------------

    pub fn get_deal(env: Env, id: u64) -> Result<Deal, Error> {
        load(&env, id)
    }

    pub fn deal_count(env: Env) -> u64 {
        env.storage()
            .instance()
            .get(&DataKey::DealCount)
            .unwrap_or(0)
    }

    /// Extends the lifetime of a deal's storage entry. Open to anyone, since a
    /// long deal must not depend on one party remembering to pay rent.
    pub fn extend(env: Env, id: u64) -> Result<(), Error> {
        let deal = load(&env, id)?;
        extend_ttl(&env, deal.id);
        Ok(())
    }
}

// ----- Validation -------------------------------------------------------------------

fn validate_terms(env: &Env, provider: &Address, terms: &DealTerms) -> Result<i128, Error> {
    let count = terms.stages.len();
    if count == 0 || count > MAX_STAGES {
        return Err(Error::InvalidTerms);
    }
    let mut total: i128 = 0;
    for st in terms.stages.iter() {
        if st.amount <= 0
            || !is_duration(st.deliver_within)
            || st.cancel_refund_bps > BPS_DENOMINATOR
        {
            return Err(Error::InvalidTerms);
        }
        total = total.checked_add(st.amount).ok_or(Error::Overflow)?;
    }

    if terms.agent_bps > MAX_AGENT_BPS || (terms.agent.is_none() && terms.agent_bps != 0) {
        return Err(Error::InvalidTerms);
    }
    if !is_duration(terms.release_delay)
        || !is_duration(terms.silence_window)
        || !is_duration(terms.route_change_delay)
    {
        return Err(Error::InvalidTerms);
    }
    let now = env.ledger().timestamp();
    if terms.fund_by <= now || terms.fund_by - now > MAX_DURATION {
        return Err(Error::InvalidTerms);
    }

    let this = env.current_contract_address();
    let mut exits = Vec::new(env);
    exits.push_back(terms.payout.clone());
    if let Some(c) = &terms.client {
        exits.push_back(c.clone());
    }
    if let Some(a) = &terms.agent {
        exits.push_back(a.clone());
    }
    if exits.contains(&this) {
        return Err(Error::InvalidTerms);
    }
    if let Some(c) = &terms.client {
        if c == &terms.payout || c == provider || Some(c) == terms.agent.as_ref() {
            return Err(Error::InvalidTerms);
        }
    }
    if let Some(r) = &terms.resolver {
        let r = Some(r);
        if r == Some(provider)
            || r == Some(&terms.payout)
            || r == terms.client.as_ref()
            || r == terms.agent.as_ref()
        {
            return Err(Error::InvalidTerms);
        }
    }
    Ok(total)
}

fn is_duration(seconds: u64) -> bool {
    seconds > 0 && seconds <= MAX_DURATION
}

/// Whether an address that funds an open deal can become its client.
fn client_is_distinct(env: &Env, deal: &Deal, client: &Address) -> bool {
    *client != env.current_contract_address()
        && *client != deal.payout
        && *client != deal.provider
        && Some(client) != deal.agent.as_ref()
        && Some(client) != deal.resolver.as_ref()
}

/// Whether an address can become the payout address of a funded deal. Keeping
/// the exits apart is what lets every transfer be attributed to one role.
fn payout_is_distinct(env: &Env, deal: &Deal, payout: &Address) -> bool {
    *payout != env.current_contract_address()
        && Some(payout) != deal.client.as_ref()
        && Some(payout) != deal.resolver.as_ref()
}

// ----- Storage ----------------------------------------------------------------------

fn load(env: &Env, id: u64) -> Result<Deal, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Deal(id))
        .ok_or(Error::NotFound)
}

fn load_funded(env: &Env, id: u64) -> Result<Deal, Error> {
    let deal = load(env, id)?;
    if deal.status != DealStatus::Funded {
        return Err(Error::WrongStatus);
    }
    Ok(deal)
}

fn save(env: &Env, deal: &Deal) {
    env.storage()
        .persistent()
        .set(&DataKey::Deal(deal.id), deal);
    extend_ttl(env, deal.id);
}

fn extend_ttl(env: &Env, id: u64) {
    let max = env.storage().max_ttl();
    let threshold = max.saturating_sub(TTL_EXTEND_MARGIN);
    env.storage()
        .persistent()
        .extend_ttl(&DataKey::Deal(id), threshold, max);
    env.storage().instance().extend_ttl(threshold, max);
}

// ----- Deal helpers -----------------------------------------------------------------

fn get_stage(deal: &Deal, stage: u32) -> Result<Stage, Error> {
    deal.stages.get(stage).ok_or(Error::NotFound)
}

fn client_of(deal: &Deal) -> Result<Address, Error> {
    deal.client.clone().ok_or(Error::WrongStatus)
}

fn is_party(deal: &Deal, who: &Address) -> bool {
    *who == deal.provider || Some(who) == deal.client.as_ref()
}

fn deadline(deal: &Deal, st: &Stage) -> Result<u64, Error> {
    deal.funded_at
        .ok_or(Error::WrongStatus)?
        .checked_add(st.deliver_within)
        .ok_or(Error::Overflow)
}

fn clear_offer(st: &mut Stage) {
    st.offer_by = None;
    st.offer_bps = 0;
}

fn clear_route(deal: &mut Deal) {
    deal.pending_payout = None;
    deal.pending_payout_at = None;
}

fn close_if_done(env: &Env, deal: &mut Deal) {
    if deal.stages.iter().all(|s| s.status.is_final()) {
        deal.status = DealStatus::Closed;
        clear_route(deal);
        events::DealClosed { deal_id: deal.id }.publish(env);
    }
}

// ----- Money ------------------------------------------------------------------------

/// `floor(amount * bps / 10_000)` for `0 <= bps <= 10_000`, computed so that it
/// cannot overflow for any valid amount. A stage must never become unpayable
/// because of arithmetic.
pub fn bps_of(amount: i128, bps: u32) -> i128 {
    let d = BPS_DENOMINATOR as i128;
    let b = bps as i128;
    (amount / d) * b + (amount % d) * b / d
}

/// Divides a payment to the provider side into (agent share, payout share).
/// Rounding favors the payout address, so nothing stays in the contract.
fn provider_shares(deal: &Deal, amount: i128) -> (i128, i128) {
    let agent = bps_of(amount, deal.agent_bps);
    (agent, amount - agent)
}

fn refund(env: &Env, mut deal: Deal, stage: u32, mut st: Stage) -> Result<(), Error> {
    let client = client_of(&deal)?;
    let amount = st.amount;
    st.status = StageStatus::Refunded;
    clear_offer(&mut st);
    deal.stages.set(stage, st);
    close_if_done(env, &mut deal);
    save(env, &deal);

    events::Refunded {
        deal_id: deal.id,
        stage,
        client: client.clone(),
        amount,
    }
    .publish(env);
    transfer(env, &deal.token, &client, amount);
    Ok(())
}

fn split(
    env: &Env,
    mut deal: Deal,
    stage: u32,
    mut st: Stage,
    provider_bps: u32,
) -> Result<(), Error> {
    let client = client_of(&deal)?;
    let provider_side = bps_of(st.amount, provider_bps);
    let client_amount = st.amount - provider_side;
    let (agent_amount, payout_amount) = provider_shares(&deal, provider_side);

    st.status = StageStatus::Split(provider_bps);
    clear_offer(&mut st);
    deal.stages.set(stage, st);
    close_if_done(env, &mut deal);
    save(env, &deal);

    events::Split {
        deal_id: deal.id,
        stage,
        provider_bps,
        client_amount,
        payout_amount,
        agent_amount,
    }
    .publish(env);
    transfer(env, &deal.token, &client, client_amount);
    pay_provider_side(env, &deal, payout_amount, agent_amount);
    Ok(())
}

fn pay_provider_side(env: &Env, deal: &Deal, payout_amount: i128, agent_amount: i128) {
    transfer(env, &deal.token, &deal.payout, payout_amount);
    if let Some(agent) = &deal.agent {
        transfer(env, &deal.token, agent, agent_amount);
    }
}

/// The only place money leaves the contract. Every caller passes the deal's
/// client, payout or agent address; tests check that no other address is ever
/// paid. Soroban does not let a contract be re-entered while it is running,
/// and every caller has already saved its new state before reaching this.
fn transfer(env: &Env, token: &Address, to: &Address, amount: i128) {
    if amount > 0 {
        token::TokenClient::new(env, token).transfer(&env.current_contract_address(), to, &amount);
    }
}
