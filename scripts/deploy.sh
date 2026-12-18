#!/usr/bin/env bash
# Builds the contract and deploys a new copy to Stellar testnet.
#
#   scripts/deploy.sh                 deploy and record it in deployments/testnet.json
#   scripts/deploy.sh --out FILE      deploy and record it in FILE instead
#
# Needs only the Stellar CLI. The deployer key is created fresh and kept in
# scripts/.demo/ (git-ignored), never in the repository.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

OUT="deployments/testnet.json"
if [[ "${1:-}" == "--out" ]]; then
  OUT="${2:?--out needs a file path}"
fi

CONFIG_DIR="scripts/.demo/stellar"
NET=(--network testnet --config-dir "$CONFIG_DIR")
WASM="target/wasm32v1-none/release/locked_route.wasm"

command -v stellar >/dev/null || { echo "Stellar CLI not found. Install it: https://developers.stellar.org/docs/tools/cli" >&2; exit 1; }
mkdir -p "$CONFIG_DIR" "$(dirname "$OUT")" scripts/.demo

echo "Building the contract..."
stellar contract build --quiet >/dev/null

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
  "deployed_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "stellar_cli": "$(stellar --version | head -n 1 | cut -d' ' -f2)"
}
EOF

echo "Contract ID: $CONTRACT_ID"
echo "Deploy transaction: https://stellar.expert/explorer/testnet/tx/$DEPLOY_TX"
echo "Recorded in $OUT"
