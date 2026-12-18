use soroban_sdk::contracterror;

/// Every failure has its own code so that tests, the demo script and the
/// website can tell exactly why a call was rejected.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// No deal or stage with that ID.
    NotFound = 1,
    /// The deal or stage is not in a state that allows this call.
    WrongStatus = 2,
    /// The address given is not the party this call requires.
    NotAuthorized = 3,
    /// A waiting period or deadline has not passed yet.
    TooEarly = 4,
    /// A deadline has already passed.
    TooLate = 5,
    /// The payout address named by the caller is not the one on record.
    RouteMismatch = 6,
    /// The amount named by the caller, or the amount received, is wrong.
    AmountMismatch = 7,
    /// The deal terms break a validation rule.
    InvalidTerms = 8,
    /// No settlement offer matches this acceptance.
    OfferMismatch = 9,
    /// The deal has no resolver.
    NoResolver = 10,
    /// An amount calculation overflowed.
    Overflow = 11,
}
