use soroban_sdk::{contracttype, Address, Vec};

/// One stage as the provider proposes it at creation.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StageTerms {
    pub amount: i128,
    /// Seconds after funding by which the provider must claim delivery.
    pub deliver_within: u64,
    /// Share of the stage, in basis points (0..=10000), that goes back to the
    /// client if the client cancels before the stage is delivered. The rest is
    /// the provider side's cancellation fee.
    pub cancel_refund_bps: u32,
}

/// Everything the provider fixes when creating a deal. Nothing here can
/// change later except the payout address, through the route-change process.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DealTerms {
    pub payout: Address,
    /// `None` leaves the deal open to whoever funds it first.
    pub client: Option<Address>,
    pub agent: Option<Address>,
    /// Agent share of each provider payment, in basis points (0..=5000).
    pub agent_bps: u32,
    pub resolver: Option<Address>,
    pub token: Address,
    pub stages: Vec<StageTerms>,
    pub release_delay: u64,
    pub silence_window: u64,
    pub route_change_delay: u64,
    /// Ledger timestamp (seconds) after which the deal can no longer be funded.
    pub fund_by: u64,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DealStatus {
    Open,
    Funded,
    Closed,
    Cancelled,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum StageStatus {
    Pending,
    /// Delivery claimed at this timestamp. The silence window runs from here.
    Delivered(u64),
    /// Approved by the client. Releasable from this timestamp.
    Approved(u64),
    Disputed,
    Paid,
    Refunded,
    /// Settled by agreement or by the resolver, with this provider share in bps.
    Split(u32),
}

impl StageStatus {
    pub fn is_final(&self) -> bool {
        matches!(self, Self::Paid | Self::Refunded | Self::Split(_))
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Stage {
    pub amount: i128,
    pub deliver_within: u64,
    pub cancel_refund_bps: u32,
    pub status: StageStatus,
    /// Who made the standing settlement offer, if any.
    pub offer_by: Option<Address>,
    /// Provider share of the standing offer, in basis points.
    pub offer_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deal {
    pub id: u64,
    pub provider: Address,
    pub payout: Address,
    pub client: Option<Address>,
    pub agent: Option<Address>,
    pub agent_bps: u32,
    pub resolver: Option<Address>,
    pub token: Address,
    pub total: i128,
    pub stages: Vec<Stage>,
    pub release_delay: u64,
    pub silence_window: u64,
    pub route_change_delay: u64,
    pub fund_by: u64,
    pub funded_at: Option<u64>,
    /// A proposed new payout address, if any.
    pub pending_payout: Option<Address>,
    /// Set when the client confirms the proposal: the change can be applied
    /// from this timestamp. `None` while only proposed.
    pub pending_payout_at: Option<u64>,
    pub status: DealStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    DealCount,
    Deal(u64),
}
