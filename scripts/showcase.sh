#!/usr/bin/env bash
# Creates the long-running example deal the website's home page links to: a
# freelance project in three milestones, with milestone 1 approved and
# milestone 2 delivered. Prints the deal ID to put in web/src/config.ts.
#
# Uses the Freelance project template's terms (release delay 2 days, silence
# window 7 days, payout change wait 7 days) plus a 10% referring agent, so the
# deal page shows all three exits and live countdowns. Testnet only.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

CONFIG_DIR="scripts/.demo/stellar"
NET=(--network testnet --config-dir "$CONFIG_DIR")
CID=$(grep -o '"contract_id": *"C[A-Z2-7]*"' deployments/testnet.json | grep -o 'C[A-Z2-7]\{55\}')
TOKEN=$(stellar contract id asset --asset native "${NET[@]}" | tr -d '\r')
DAY=86400
XLM=10000000

mkdir -p "$CONFIG_DIR"
for r in client provider payout agent resolver; do
  stellar keys generate "lr-show-$r" --fund --overwrite "${NET[@]}" >/dev/null 2>&1 &
done
wait
addr() { stellar keys address "lr-show-$1" --config-dir "$CONFIG_DIR" | tr -d '\r'; }
CLIENT=$(addr client); PROVIDER=$(addr provider); PAYOUT=$(addr payout); AGENT=$(addr agent); RESOLVER=$(addr resolver)

call() {
  local source=$1; shift
  stellar contract invoke --id "$CID" --source-account "lr-show-$source" "${NET[@]}" -- "$@" 2>/dev/null | tr -d '\r"'
}

STAGES="{\"amount\":\"$((800 * XLM))\",\"deliver_within\":$((21 * DAY)),\"cancel_refund_bps\":5000},{\"amount\":\"$((1500 * XLM))\",\"deliver_within\":$((60 * DAY)),\"cancel_refund_bps\":7500},{\"amount\":\"$((700 * XLM))\",\"deliver_within\":$((90 * DAY)),\"cancel_refund_bps\":9000}"
TERMS="{\"payout\":\"$PAYOUT\",\"client\":\"$CLIENT\",\"agent\":\"$AGENT\",\"agent_bps\":1000,\"resolver\":\"$RESOLVER\",\"token\":\"$TOKEN\",\"stages\":[$STAGES],\"release_delay\":$((2 * DAY)),\"silence_window\":$((7 * DAY)),\"route_change_delay\":$((7 * DAY)),\"fund_by\":$(( $(date +%s) + 7 * DAY ))}"

DEAL=$(call provider create_deal --provider "$PROVIDER" --terms "$TERMS")
call client fund --id "$DEAL" --client "$CLIENT" --expected_payout "$PAYOUT" --expected_total $((3000 * XLM)) >/dev/null
call provider mark_delivered --id "$DEAL" --stage 0 >/dev/null
call client approve --id "$DEAL" --stage 0 >/dev/null
call provider mark_delivered --id "$DEAL" --stage 1 >/dev/null

echo "Showcase deal: $DEAL"
echo "Set SHOWCASE_DEAL = $DEAL in web/src/config.ts"
