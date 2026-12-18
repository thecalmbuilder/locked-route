#!/usr/bin/env bash
# Deploys a new copy of the contract to Stellar testnet.
#
#   scripts/deploy.sh                  build locally, deploy, record in deployments/testnet.json
#   scripts/deploy.sh --release TAG    deploy the wasm attached to GitHub release TAG instead
#   scripts/deploy.sh --out FILE       record the deployment in FILE
#
# Official deployments use --release, so the deployed bytes are the attested
# release build that scripts/verify-build.sh can reproduce.
#
# Needs only the Stellar CLI. The deployer key is created fresh and kept in
# scripts/.demo/ (git-ignored), never in the repository.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

OUT="deployments/testnet.json"
RELEASE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --out) OUT="${2:?--out needs a file path}"; shift 2 ;;
    --release) RELEASE="${2:?--release needs a tag such as v1.0.0}"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done
REPO="thecalmbuilder/locked-route"

CONFIG_DIR="scripts/.demo/stellar"
NET=(--network testnet --config-dir "$CONFIG_DIR")
WASM="target/wasm32v1-none/release/locked_route.wasm"

command -v stellar >/dev/null || { echo "Stellar CLI not found. Install it: https://developers.stellar.org/docs/tools/cli" >&2; exit 1; }
mkdir -p "$CONFIG_DIR" "$(dirname "$OUT")" scripts/.demo

if [[ -n "$RELEASE" ]]; then
  echo "Downloading the wasm of release $RELEASE..."
  WASM="scripts/.demo/locked_route-$RELEASE.wasm"
  BASE="https://github.com/$REPO/releases/download/$RELEASE"
  curl -fsSL "$BASE/locked_route.wasm" -o "$WASM"
  EXPECTED="$(curl -fsSL "$BASE/locked_route.wasm.sha256" | cut -d' ' -f1)"
  ACTUAL="$(sha256sum "$WASM" | cut -d' ' -f1)"
  [[ "$EXPECTED" == "$ACTUAL" ]] || { echo "SHA-256 mismatch: release says $EXPECTED, file is $ACTUAL" >&2; exit 1; }
else
  echo "Building the contract..."
  stellar contract build --quiet >/dev/null
fi

echo "Creating and funding a deployer account on testnet..."
stellar keys generate lr-deployer --fund --overwrite "${NET[@]}" >/dev/null 2>&1

echo "Deploying..."
LOG="scripts/.demo/deploy.log"
CONTRACT_ID="$(stellar contract deploy --wasm "$WASM" --source-account lr-deployer "${NET[@]}" 2>"$LOG" | tail -n 1 | tr -d '\r')"
[[ "$CONTRACT_ID" =~ ^C[A-Z2-7]{55}$ ]] || { echo "Deploy failed. See $LOG" >&2; cat "$LOG" >&2; exit 1; }

WASM_HASH="$(grep -o 'wasm hash [0-9a-f]\{64\}' "$LOG" | head -n 1 | cut -d' ' -f3)"
DEPLOY_TX="$(grep -o 'tx/[0-9a-f]\{64\}' "$LOG" | tail -n 1 | cut -d/ -f2)"
TOKEN="$(stellar contract id asset --asset native "${NET[@]}" | tr -d '\r')"

cat >"$OUT" <<EOF
{
  "network": "testnet",
  "network_passphrase": "Test SDF Network ; September 2015",
  "contract_id": "$CONTRACT_ID",
  "wasm_hash": "$WASM_HASH",
  "deploy_tx": "$DEPLOY_TX",
  "native_xlm_token": "$TOKEN",
  "release_tag": "$RELEASE",
  "deployed_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "stellar_cli": "$(stellar --version | head -n 1 | cut -d' ' -f2)"
}
EOF

echo "Contract ID: $CONTRACT_ID"
echo "Deploy transaction: https://stellar.expert/explorer/testnet/tx/$DEPLOY_TX"
echo "Recorded in $OUT"
