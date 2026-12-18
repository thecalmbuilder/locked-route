// The contract ID comes from the deployment record, so the site, the README
// and the demo script cannot drift apart after a redeploy.
import deployment from "../../deployments/testnet.json";

export const NETWORK_PASSPHRASE: string = deployment.network_passphrase;
export const CONTRACT_ID: string = deployment.contract_id;
export const TOKEN_ID: string = deployment.native_xlm_token;
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const LAB_FRIENDBOT = "https://lab.stellar.org/account/fund?$=network$id=testnet";
export const REPO_URL = "https://github.com/thecalmbuilder/locked-route";

/** Stroops per XLM. Stellar amounts carry seven decimal places. */
export const STROOPS = 10_000_000n;

/** The deal the home page links to as a live example, created by scripts/showcase.sh. */
export const SHOWCASE_DEAL = 15;
export const SHOWCASE_STAGE_NAMES = ["Design", "Build", "Launch and handover"];
