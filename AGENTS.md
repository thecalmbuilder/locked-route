# AGENTS.md

Exact steps to build, test and run Locked Route. Testnet only. No secrets or environment variables are needed.

## Facts

| | |
|---|---|
| Contract ID (testnet) | `CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM` |
| Network passphrase | `Test SDF Network ; September 2015` |
| Token used by the demo | Native XLM, Stellar Asset Contract `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Deployment record | `deployments/testnet.json` (the website and the demo read the contract ID from here) |
| Live site | https://thecalmbuilder.github.io/locked-route/ |

## Versions

| Tool | Version | Check |
|---|---|---|
| Rust | 1.100.1 with target `wasm32v1-none` (rustup installs both from `rust-toolchain.toml`) | `rustc --version` |
| Stellar CLI | 30.0.1 | `stellar --version` |
| Node.js | 22.12 or later | `node --version` |
| Bash | Any. On Windows, Git Bash | |

## Commands

Run from the repository root unless stated.

| Step | Command | Expected result |
|---|---|---|
| Contract tests | `cargo test` | `test result: ok. 62 passed; 0 failed`, after about five minutes on a first run (build included) in debug mode. `cargo test --release` is faster once built. The property test runs 256 cases by default; CI sets `PROPTEST_CASES=3000` |
| Lint | `cargo fmt --all --check` and `cargo clippy --all-targets -- -D warnings` | No output from fmt, no warnings from clippy |
| Build the contract | `stellar contract build` | `target/wasm32v1-none/release/locked_route.wasm`, about 29 KB |
| Demo on testnet | `scripts/demo.sh` | About five minutes. Prints each step, ends with `All six stories completed in <N>s. Record written to docs/DEMO-RUN.md`, exit code 0 |
| Demo on a fresh contract | `scripts/demo.sh --fresh` | Same, against a new copy deployed for that run only |
| Deploy a new copy | `scripts/deploy.sh` | Prints the new contract ID and rewrites `deployments/testnet.json` |
| Archive contract events | `node scripts/archive-events.mjs <dir>` | Prints `<contract ID>: <n> new events, <total> in total, ledgers <from> to <to>` and writes `<dir>/<contract ID>.json`. The `Archive contract events` workflow runs it daily on the `history` branch |
| Website install | `cd web && npm ci` | Installs without errors |
| Website dev server | `npm run dev` (in `web/`) | Serves http://localhost:5173 |
| Website checks | `npm run lint`, `npm test`, `npm run build` (in `web/`) | No lint errors; `Tests 41 passed (41)`; `web/dist` built |
| Website on testnet | `npm run test:testnet` (in `web/`) | About a minute. Creates, funds and releases a real deal through the site's code; `1 passed` |

The demo and the deploy script create their own testnet accounts with Friendbot and keep the keys in `scripts/.demo/`, which git ignores.

## Layout

| Path | What |
|---|---|
| `contracts/locked_route/src/lib.rs` | The contract |
| `contracts/locked_route/src/test/` | Unit, authority, scenario and property tests |
| `scripts/` | `demo.sh`, `deploy.sh`, `showcase.sh` (creates the showcase deal), `bindings.sh` (regenerates `web/src/contract/`), `archive-events.mjs` (saves the contract's events for the deal page) |
| `web/` | The website: Vite, React, TypeScript, Stellar Wallets Kit |
| `docs/` | Threat model, demo record, build spec, submission text |

## If something fails

| Symptom | Cause and fix |
|---|---|
| `Stellar CLI not found` | Install Stellar CLI 30.0.1 and put it on PATH |
| A demo step fails with `TooEarly` five times | The testnet ledger clock is behind. Run the demo again |
| Friendbot or RPC errors | Testnet is busy or down. Wait and run again |
| The website shows "This account does not exist on testnet yet" | Fund the wallet's account with Friendbot first |
