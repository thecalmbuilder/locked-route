// Turns contract, RPC and wallet failures into sentences a non-technical user
// can act on. Contract error names match `contracts/locked_route/src/errors.rs`.

const CONTRACT: Record<string, string> = {
  NotFound: "There is no deal or stage with that number.",
  WrongStatus: "This step is not available in the deal’s current state. Reload the page to see the latest state.",
  NotAuthorized: "The connected account does not hold the role this step needs.",
  TooEarly: "The waiting period for this step has not ended yet.",
  TooLate: "The deadline for this step has passed.",
  RouteMismatch: "The payout address does not match the one on record.",
  AmountMismatch: "The amount does not match the deal’s total, or the full amount did not arrive.",
  InvalidTerms: "The terms break a rule: check the addresses, amounts and waiting periods.",
  OfferMismatch: "The split does not match the standing offer.",
  NoResolver: "This deal has no resolver.",
  Overflow: "An amount is too large to handle.",
};

const BY_CODE = Object.keys(CONTRACT);

export function describeError(e: unknown): string {
  const text = messageOf(e);

  const named = BY_CODE.find((name) => text === name || text.includes(`"${name}"`));
  if (named) return CONTRACT[named];
  const code = /Error\(Contract, #(\d+)\)/.exec(text);
  if (code) return CONTRACT[BY_CODE[Number(code[1]) - 1]] ?? `The contract rejected the call (code ${code[1]}).`;

  if (/account not found|not found.*account|Account .* does not exist/i.test(text)) {
    return "This account does not exist on testnet yet. Fund it with testnet XLM first, then try again.";
  }
  if (/reject|declin|cancel|denied/i.test(text)) return "The request was cancelled in the wallet.";
  if (/insufficient|underfunded|balance/i.test(text)) return "The account does not hold enough XLM for this step and its network fee.";
  if (/Error\(Auth/i.test(text)) return "This step needs the signature of a different account.";
  if (/timeout|timed out|failed to fetch|network/i.test(text)) {
    return "The testnet node did not answer. Check your connection and try again.";
  }
  return text.length > 200 ? `${text.slice(0, 200)}…` : text || "Something went wrong.";
}

function messageOf(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object") {
    const m = (e as { message?: unknown }).message;
    if (typeof m === "string") return m;
  }
  return String(e ?? "");
}
