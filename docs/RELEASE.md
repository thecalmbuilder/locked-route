# Releasing the contract

How a contract version goes from a commit to testnet, the Stellar Registry and a build anyone can check. Testnet only.

## What a release guarantees

- **Reproducible.** [`scripts/build-release.sh`](../scripts/build-release.sh) builds inside `docker.io/stellar/stellar-cli:30.0.1`, pinned by digest, with `--locked`. The release workflow builds twice and fails unless both builds have the same SHA-256.
- **Attested (SEP-55).** The wasm carries `source_repo=github:thecalmbuilder/locked-route`, and the workflow publishes a GitHub build attestation for it. Explorers can follow it from the deployed code to the workflow run and commit.
- **Rebuildable (SEP-58).** The wasm also records how it was built (`bldimg`, `bldopt`). [`scripts/verify-build.sh`](../scripts/verify-build.sh) downloads the deployed wasm, rebuilds the tagged source and compares the hashes.
- **Named.** The wasm is published to the Stellar Registry as `unverified/locked-route` with a version, and the deployed contract is registered under the same name.

## Steps

Run from the repository root in Bash, with the Stellar CLI, Docker and the registry plugin (`cargo install --locked stellar-registry-cli --version 0.3.3`). `VERSION` is the new version, for example `1.0.0`.

1. Tag the commit and push the tag. The **Release contract** workflow builds, attests and creates the GitHub release with `locked_route.wasm` and its `.sha256`.
   ```
   git tag v$VERSION && git push origin v$VERSION
   ```
2. Deploy the release wasm. This checks the SHA-256 and records the contract ID and the tag in `deployments/testnet.json`.
   ```
   scripts/deploy.sh --release v$VERSION
   ```
3. Publish the wasm and register the contract name. Try each with `--dry-run` first.
   ```
   C="--network testnet --config-dir scripts/.demo/stellar --source-account lr-publisher"
   stellar keys generate lr-publisher --fund --overwrite --network testnet --config-dir scripts/.demo/stellar
   stellar registry publish --wasm scripts/.demo/locked_route-v$VERSION.wasm --wasm-name unverified/locked-route --binver $VERSION $C
   stellar registry register-contract --contract-name unverified/locked-route --contract-address <CONTRACT_ID> $C
   ```
   A later version uses `update-contract-address` instead of `register-contract`, with the same `lr-publisher` key as owner.
4. Check the deployed bytes: `scripts/verify-build.sh` must print `MATCH`.
5. Rerun `scripts/demo.sh`, then `scripts/showcase.sh` (one after the other: both create deals, and a deal created in between makes the other transaction fail), set `SHOWCASE_DEAL` in `web/src/config.ts`, and update the contract ID in README.md, AGENTS.md and docs/SUBMISSION.md.

## Releases

| Version | Date | Wasm SHA-256 | Contract | Checks |
|---|---|---|---|---|
| [v1.0.0](https://github.com/thecalmbuilder/locked-route/releases/tag/v1.0.0) | 2026-12-18 | `8d5a74673fdf4079756d7ecff580b894c265839a9bd569a0199152832183df23` | `CBSZMTK2GD6FCYVJDXUN5Y7WX43W3F2A2RKPNRCRDBVQFAXXYHCYHHVM` | The tag build produced the same hash twice, and a later rebuild on a fresh runner matched it. `gh attestation verify` on the deployed wasm names `release.yml` at `refs/tags/v1.0.0`, commit `7d1f72a`. The Registry returns the same hash and contract for `unverified/locked-route` 1.0.0. All six demo stories passed (`docs/DEMO-RUN.md`) |
