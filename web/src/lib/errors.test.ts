import { describe, expect, it } from "vitest";
import { describeError } from "./errors";

describe("describeError", () => {
  it("explains contract errors by name and by code", () => {
    expect(describeError({ message: "TooEarly" })).toMatch(/waiting period/);
    expect(describeError(new Error("HostError: Error(Contract, #6)"))).toMatch(/payout address does not match/);
  });
  it("explains an account that does not exist yet", () => {
    expect(describeError(new Error("Account not found: GABC"))).toMatch(/does not exist on testnet/);
  });
  it("explains a cancelled wallet request", () => {
    expect(describeError(new Error("User rejected the request"))).toMatch(/cancelled in the wallet/);
  });
});
