//! One event per state change, each with the deal ID as a topic, so that the
//! proof-of-funds page can rebuild a deal's history from events alone.

use soroban_sdk::{contractevent, Address};

#[contractevent]
pub struct DealCreated {
    #[topic]
    pub deal_id: u64,
    pub provider: Address,
    pub payout: Address,
    pub token: Address,
    pub total: i128,
}

#[contractevent]
pub struct DealCancelled {
    #[topic]
    pub deal_id: u64,
}

#[contractevent]
pub struct DealFunded {
    #[topic]
    pub deal_id: u64,
    pub client: Address,
    pub total: i128,
}

/// The client ended the deal early. Each stage it settled has its own
/// `Split` or `Refunded` event.
#[contractevent]
pub struct ClientCancelled {
    #[topic]
    pub deal_id: u64,
    pub stages: u32,
}

#[contractevent]
pub struct DealClosed {
    #[topic]
    pub deal_id: u64,
}

#[contractevent]
pub struct Delivered {
    #[topic]
    pub deal_id: u64,
    pub stage: u32,
}

#[contractevent]
pub struct Approved {
    #[topic]
    pub deal_id: u64,
    pub stage: u32,
    pub release_at: u64,
}

#[contractevent]
pub struct Frozen {
    #[topic]
    pub deal_id: u64,
    pub stage: u32,
}

#[contractevent]
pub struct Released {
    #[topic]
    pub deal_id: u64,
    pub stage: u32,
    pub payout: Address,
    pub payout_amount: i128,
    pub agent_amount: i128,
}

#[contractevent]
pub struct Refunded {
    #[topic]
    pub deal_id: u64,
    pub stage: u32,
    pub client: Address,
    pub amount: i128,
}

#[contractevent]
pub struct SettlementOffered {
    #[topic]
    pub deal_id: u64,
    pub stage: u32,
    pub by: Address,
    pub provider_bps: u32,
}

#[contractevent]
pub struct Split {
    #[topic]
    pub deal_id: u64,
    pub stage: u32,
    pub provider_bps: u32,
    pub client_amount: i128,
    pub payout_amount: i128,
    pub agent_amount: i128,
}

#[contractevent]
pub struct RouteProposed {
    #[topic]
    pub deal_id: u64,
    pub new_payout: Address,
}

#[contractevent]
pub struct RouteConfirmed {
    #[topic]
    pub deal_id: u64,
    pub new_payout: Address,
    pub effective_at: u64,
}

#[contractevent]
pub struct RouteCancelled {
    #[topic]
    pub deal_id: u64,
    pub by: Address,
}

#[contractevent]
pub struct RouteApplied {
    #[topic]
    pub deal_id: u64,
    pub old_payout: Address,
    pub new_payout: Address,
}
