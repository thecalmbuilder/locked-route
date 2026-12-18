#!/usr/bin/env bash
# Runs the six Locked Route stories against Stellar testnet and records every
# transaction in docs/DEMO-RUN.md.
#
#   scripts/demo.sh            use the contract in deployments/testnet.json
#   scripts/demo.sh --fresh    deploy a new copy for this run only
#
# Needs only the Stellar CLI. Every run creates new testnet accounts and keeps
# their keys in scripts/.demo/ (git-ignored). Testnet only: no real money.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

CONFIG_DIR="scripts/.demo/stellar"
NET=(--network testnet --config-dir "$CONFIG_DIR")
DELAY=20                      # release delay, silence window and short deadline, in seconds
LONG=86400                    # deadline for stages that are not meant to expire during the demo
STAGE=500000000               # 50 XLM in stroops (7 decimal places)
AGENT_BPS=1000                # agent commission: 10%
CANCEL_BPS=7500               # share of an undelivered stage refunded if the client cancels: 75%
EXPLORER="https://stellar.expert/explorer/testnet/tx"
RECORD="scripts/.demo/DEMO-RUN.md"
STARTED=$(date +%s)

command -v stellar >/dev/null || { echo "Stellar CLI not found. Install it: https://developers.stellar.org/docs/tools/cli" >&2; exit 1; }
mkdir -p "$CONFIG_DIR"

# ----- Output helpers ------------------------------------------------------------

say()   { printf '%s\n' "$*"; }
title() { printf '\n=== %s ===\n' "$*"; printf '\n## %s\n\n| Step | Result |\n|---|---|\n' "$*" >>"$RECORD"; }
note()  { printf '  %s\n' "$*"; }
row()   { printf '| %s | %s |\n' "$1" "$2" >>"$RECORD"; }

xlm() { # stroops -> XLM with 7 decimals
  local v=$1 sign=""
  [[ $v == -* ]] && { sign="-"; v=${v#-}; }
  printf '%s%d.%07d' "$sign" $((v / 10000000)) $((v % 10000000))
}

error_name() {
  case "$1" in
    1) echo NotFound ;; 2) echo WrongStatus ;; 3) echo NotAuthorized ;; 4) echo TooEarly ;;
    5) echo TooLate ;; 6) echo RouteMismatch ;; 7) echo AmountMismatch ;; 8) echo InvalidTerms ;;
    9) echo OfferMismatch ;; 10) echo NoResolver ;; 11) echo Overflow ;; *) echo "code $1" ;;
  esac
}

# ----- Chain helpers -------------------------------------------------------------

ERR="scripts/.demo/last-error.log"

# call SOURCE FUNCTION ARGS... : runs a contract call and prints its return value.
# Sets TX to the transaction hash when the call was sent to the network.
call() {
  local source=$1; shift
  local out
  TX=""
  if ! out=$(stellar contract invoke --id "$CID" --source-account "$source" "${NET[@]}" -- "$@" 2>"$ERR"); then
    return 1
  fi
  TX=$(grep -o 'tx/[0-9a-f]\{64\}' "$ERR" | tail -n 1 | cut -d/ -f2 || true)
  printf '%s' "$out" | tr -d '\r"'
}

# step LABEL SOURCE FUNCTION ARGS... : a call that must succeed.
step() {
  local label=$1; shift
  local value tries=0
  until value=$(call "$@"); do
    # The ledger close time can trail the local clock by a few seconds, so a
    # call made right at the end of a waiting period may be a little early.
    if grep -q 'Error(Contract, #4)' "$ERR" && (( tries < 5 )); then
      tries=$((tries + 1)); sleep 3; continue
    fi
    say "FAILED: $label"; cat "$ERR" >&2; exit 1
  done
  TX=$(grep -o 'tx/[0-9a-f]\{64\}' "$ERR" | tail -n 1 | cut -d/ -f2 || true)
  if [[ -n $TX ]]; then
    note "$label"; note "  $EXPLORER/$TX"
    row "$label" "[\`${TX:0:12}…\`]($EXPLORER/$TX)"
  else
    note "$label"
  fi
  LAST=$value
}

# blocked LABEL SOURCE FUNCTION ARGS... : a call that must be rejected.
blocked() {
  local label=$1; shift
  if call "$@" >/dev/null; then
    say "UNEXPECTED: '$label' was allowed"; exit 1
  fi
  local code reason
  code=$(grep -o 'Error(Contract, #[0-9]*)' "$ERR" | head -n 1 | grep -o '[0-9]*' || true)
  if [[ -n $code ]]; then
    reason="contract error $(error_name "$code")"
  elif grep -qiE 'auth|sign' "$ERR"; then
    reason="signature of the required role is missing"
  else
    reason="rejected: $(grep -m1 -i 'error' "$ERR" | tr -d '\r' | cut -c1-120)"
  fi
  note "BLOCKED  $label -> $reason"
  row "Attempt: $label" "**Blocked**: $reason"
}

# Waits until the deal's own clock allows the next step, plus a small margin.
wait_until() {
  local target=$(( $1 + 2 )) now
  now=$(date +%s)
  if (( now < target )); then
    note "Waiting $(( target - now ))s for the deal's waiting period to pass..."
    sleep $(( target - now ))
  fi
}

addr()    { stellar keys address "lr-$1" --config-dir "$CONFIG_DIR" | tr -d '\r'; }
balance() { stellar contract invoke --id "$TOKEN" --source-account lr-bystander "${NET[@]}" -- balance --id "$1" 2>/dev/null | tr -d '\r"'; }

# The deal's current payout address. (`call` strips quotes from the JSON.)
payout_of() { call lr-bystander get_deal --id "$1" | grep -o '[{,]payout:G[A-Z2-7]\{55\}' | cut -d: -f2; }

# terms ID_CLIENT DELIVER_WITHIN AMOUNT... : JSON deal terms with the standard roles.
terms() {
  local deliver=$1; shift
  local stages="" a
  for a in "$@"; do stages+="${stages:+,}{\"amount\":\"$a\",\"deliver_within\":$deliver,\"cancel_refund_bps\":$CANCEL_BPS}"; done
  printf '{"payout":"%s","client":"%s","agent":"%s","agent_bps":%d,"resolver":"%s","token":"%s","stages":[%s],"release_delay":%d,"silence_window":%d,"route_change_delay":%d,"fund_by":%d}' \
    "$PAYOUT" "$CLIENT" "$AGENT" "$AGENT_BPS" "$RESOLVER" "$TOKEN" "$stages" \
    "$DELAY" "$DELAY" "$DELAY" $(( $(date +%s) + 3600 ))
}

# new_deal LABEL DELIVER_WITHIN AMOUNT... : creates and funds a deal, sets DEAL.
new_deal() {
  local label=$1; shift
  local total=0 a
  for a in "${@:2}"; do total=$(( total + a )); done
  step "Provider creates the deal ($label)" lr-provider create_deal --provider "$PROVIDER" --terms "$(terms "$@")"
  DEAL=$LAST
  step "Client funds deal $DEAL with $(xlm "$total") XLM, naming the payout address and total it expects" \
    lr-client fund --id "$DEAL" --client "$CLIENT" --expected_payout "$PAYOUT" --expected_total "$total"
  FUNDED_AT=$(date +%s)
}

# ----- Setup ---------------------------------------------------------------------

say "Locked Route demo on Stellar testnet. Testnet only: no real money."
say ""
say "Building the contract..."
stellar contract build --quiet >/dev/null 2>&1

if [[ "${1:-}" == "--fresh" ]]; then
  say "Deploying a fresh copy for this run..."
  scripts/deploy.sh --out scripts/.demo/fresh.json >/dev/null
  DEPLOYMENT=scripts/.demo/fresh.json
else
  DEPLOYMENT=deployments/testnet.json
fi
CID=$(grep -o '"contract_id": *"C[A-Z2-7]*"' "$DEPLOYMENT" | grep -o 'C[A-Z2-7]\{55\}')
TOKEN=$(stellar contract id asset --asset native "${NET[@]}" | tr -d '\r')
say "Contract: $CID"

say "Creating and funding seven new testnet accounts..."
ROLES=(client provider payout agent resolver attacker bystander)
for r in "${ROLES[@]}"; do
  stellar keys generate "lr-$r" --fund --overwrite "${NET[@]}" >/dev/null 2>&1 &
done
wait
CLIENT=$(addr client); PROVIDER=$(addr provider); PAYOUT=$(addr payout)
AGENT=$(addr agent); RESOLVER=$(addr resolver); ATTACKER=$(addr attacker)
for r in "${ROLES[@]}"; do note "$(printf '%-9s' "$r") $(addr "$r")"; done

cat >"$RECORD" <<EOF
# Demo run on Stellar testnet

Generated by \`scripts/demo.sh\` on $(date -u +"%Y-%m-%d %H:%M UTC"). Testnet only: no real money.

- Contract: [\`$CID\`](https://stellar.expert/explorer/testnet/contract/$CID)
- Token: native XLM through its Stellar Asset Contract \`$TOKEN\`
- Each stage: $(xlm $STAGE) XLM. Agent commission: $((AGENT_BPS / 100))%. Release delay, silence window and route-change delay: ${DELAY} seconds. Refund if the client cancels before delivery: $((CANCEL_BPS / 100))%.

| Role | Address |
|---|---|
| Client | \`$CLIENT\` |
| Provider | \`$PROVIDER\` |
| Payout | \`$PAYOUT\` |
| Agent | \`$AGENT\` |
| Resolver | \`$RESOLVER\` |
| Attacker | \`$ATTACKER\` |
| Bystander | \`$(addr bystander)\` |

Rows marked **Blocked** were rejected during simulation, so they have no transaction.
EOF

# ----- Start the clocks for stories 3 and 4 ----------------------------------------

title "Before the stories: start the clocks for stories 3 and 4"
note "Stories 3 and 4 wait on the deal clock, so their deals start now and their"
note "waiting periods run while stories 1 and 2 play."
new_deal "story 3, delivery due in ${DELAY}s" "$DELAY" "$STAGE"
DEAL3=$DEAL; FUNDED3=$FUNDED_AT
blocked "story 3: a bystander claims a refund before the delivery deadline" \
  lr-bystander claim_refund --id "$DEAL3" --stage 0
new_deal "story 4" "$LONG" "$STAGE"
DEAL4=$DEAL
step "Story 4: provider marks stage 0 delivered. The client will stay silent" \
  lr-provider mark_delivered --id "$DEAL4" --stage 0
DELIVERED4=$(date +%s)

# ----- Story 1 -------------------------------------------------------------------

title "Story 1: Happy path"
new_deal "one stage" "$LONG" "$STAGE"
step "Provider marks stage 0 delivered" lr-provider mark_delivered --id "$DEAL" --stage 0
step "Client approves stage 0. Release is possible in ${DELAY}s" lr-client approve --id "$DEAL" --stage 0
APPROVED_AT=$(date +%s)
P0=$(balance "$PAYOUT"); A0=$(balance "$AGENT")
wait_until $(( APPROVED_AT + DELAY ))
step "Anyone releases stage 0" lr-bystander release --id "$DEAL" --stage 0
P1=$(balance "$PAYOUT"); A1=$(balance "$AGENT")
note "Payout received $(xlm $((P1 - P0))) XLM, agent received $(xlm $((A1 - A0))) XLM"
row "Payout address received" "$(xlm $((P1 - P0))) XLM (expected $(xlm $((STAGE - STAGE * AGENT_BPS / 10000))))"
row "Agent received" "$(xlm $((A1 - A0))) XLM (expected $(xlm $((STAGE * AGENT_BPS / 10000))))"
(( P1 - P0 == STAGE - STAGE * AGENT_BPS / 10000 && A1 - A0 == STAGE * AGENT_BPS / 10000 )) || { say "Unexpected amounts"; exit 1; }

# ----- Story 2 -------------------------------------------------------------------

title "Story 2: Redirect attempt"
step "Provider creates the deal (two stages)" lr-provider create_deal --provider "$PROVIDER" --terms "$(terms "$LONG" "$STAGE" "$STAGE")"
DEAL=$LAST
TOTAL=$(( 2 * STAGE ))
blocked "a tampered website asks the client to fund with the attacker's payout address" \
  lr-client fund --id "$DEAL" --client "$CLIENT" --expected_payout "$ATTACKER" --expected_total "$TOTAL"
step "Client funds deal $DEAL, naming the real payout address" \
  lr-client fund --id "$DEAL" --client "$CLIENT" --expected_payout "$PAYOUT" --expected_total "$TOTAL"
LOCKED=$(balance "$CID"); ATT0=$(balance "$ATTACKER")
step "Attacker, using a stolen copy of the provider's key, proposes the attacker's address as the new payout" \
  lr-provider propose_route --id "$DEAL" --new_payout "$ATTACKER"
blocked "attacker applies the change without the client's confirmation" lr-attacker apply_route --id "$DEAL"
blocked "attacker confirms the change in the client's name" lr-attacker confirm_route --id "$DEAL" --new_payout "$ATTACKER"
step "Provider marks stage 0 delivered" lr-provider mark_delivered --id "$DEAL" --stage 0
blocked "attacker releases stage 0 before the silence window ends" lr-attacker release --id "$DEAL" --stage 0
blocked "attacker offers a settlement as a party to the deal" \
  lr-attacker offer_settlement --id "$DEAL" --stage 1 --by "$ATTACKER" --provider_bps 10000
blocked "attacker approves stage 1 in the client's name" lr-attacker approve --id "$DEAL" --stage 1
step "Client sees the pending change on the deal page and cancels it" lr-client cancel_route --id "$DEAL" --by "$CLIENT"
LOCKED1=$(balance "$CID"); ATT1=$(balance "$ATTACKER")
note "Contract balance unchanged: $([[ $LOCKED == "$LOCKED1" ]] && echo yes || echo NO). Attacker balance unchanged: $([[ $ATT0 == "$ATT1" ]] && echo yes || echo NO)"
row "Contract balance before and after" "$(xlm "$LOCKED") XLM, $(xlm "$LOCKED1") XLM"
row "Attacker balance before and after" "$(xlm "$ATT0") XLM, $(xlm "$ATT1") XLM"
row "Payout address on record" "\`$(payout_of "$DEAL")\`"
[[ $LOCKED == "$LOCKED1" && $ATT0 == "$ATT1" && $(payout_of "$DEAL") == "$PAYOUT" ]] || { say "Funds moved"; exit 1; }

# ----- Story 3 -------------------------------------------------------------------

title "Story 3: Missed deadline"
note "Deal $DEAL3 was funded before story 1. The provider never claimed delivery."
wait_until $(( FUNDED3 + DELAY ))
C0=$(balance "$CLIENT")
step "Deadline passed. A bystander triggers the refund" lr-bystander claim_refund --id "$DEAL3" --stage 0
C1=$(balance "$CLIENT")
note "Client refunded $(xlm $((C1 - C0))) XLM without anyone's permission"
row "Client refunded" "$(xlm $((C1 - C0))) XLM"
(( C1 - C0 == STAGE )) || { say "Unexpected refund"; exit 1; }

# ----- Story 4 -------------------------------------------------------------------

title "Story 4: Silent client"
note "Deal $DEAL4 was marked delivered before story 1. The client has said nothing since."
wait_until $(( DELIVERED4 + DELAY ))
P0=$(balance "$PAYOUT"); A0=$(balance "$AGENT")
step "Silence window over. A bystander triggers the release" lr-bystander release --id "$DEAL4" --stage 0
P1=$(balance "$PAYOUT"); A1=$(balance "$AGENT")
note "Provider side received $(xlm $((P1 - P0 + A1 - A0))) XLM"
row "Payout and agent received" "$(xlm $((P1 - P0 + A1 - A0))) XLM"
(( P1 - P0 + A1 - A0 == STAGE )) || { say "Unexpected release"; exit 1; }

# ----- Story 5 -------------------------------------------------------------------

title "Story 5: Freeze and resolve"
new_deal "one stage" "$LONG" "$STAGE"
step "Provider marks stage 0 delivered" lr-provider mark_delivered --id "$DEAL" --stage 0
step "Client approves stage 0" lr-client approve --id "$DEAL" --stage 0
step "Client changes their mind and freezes stage 0" lr-client freeze --id "$DEAL" --stage 0
C0=$(balance "$CLIENT"); P0=$(balance "$PAYOUT"); A0=$(balance "$AGENT"); R0=$(balance "$RESOLVER")
step "Resolver splits the stage 60% provider side, 40% client" lr-resolver resolve --id "$DEAL" --stage 0 --provider_bps 6000
C1=$(balance "$CLIENT"); P1=$(balance "$PAYOUT"); A1=$(balance "$AGENT"); R1=$(balance "$RESOLVER")
note "Client +$(xlm $((C1 - C0))), payout +$(xlm $((P1 - P0))), agent +$(xlm $((A1 - A0))) XLM. The resolver paid only the network fee."
row "Client received" "$(xlm $((C1 - C0))) XLM"
row "Payout received" "$(xlm $((P1 - P0))) XLM"
row "Agent received" "$(xlm $((A1 - A0))) XLM"
row "Resolver balance change" "$(xlm $((R1 - R0))) XLM (network fee only)"
(( C1 - C0 + P1 - P0 + A1 - A0 == STAGE && R1 <= R0 )) || { say "Unexpected split"; exit 1; }

# ----- Story 6 -------------------------------------------------------------------

title "Story 6: The client cancels"
new_deal "two stages" "$LONG" "$STAGE" "$STAGE"
step "Provider marks stage 0 delivered" lr-provider mark_delivered --id "$DEAL" --stage 0
blocked "provider tries to cancel the deal in the client's name" lr-provider cancel_deal --id "$DEAL"
C0=$(balance "$CLIENT"); P0=$(balance "$PAYOUT"); A0=$(balance "$AGENT")
step "Client cancels. Stage 1 was not delivered, so $((CANCEL_BPS / 100))% of it goes back to the client" lr-client cancel_deal --id "$DEAL"
C1=$(balance "$CLIENT"); P1=$(balance "$PAYOUT"); A1=$(balance "$AGENT")
REFUND=$(( STAGE / 10000 * CANCEL_BPS + STAGE % 10000 * CANCEL_BPS / 10000 ))
note "Client +$(xlm $((C1 - C0))), payout +$(xlm $((P1 - P0))), agent +$(xlm $((A1 - A0))) XLM. Stage 0 was delivered and is untouched."
row "Client received (stage 1 refund, less the network fee the client paid to cancel)" "$(xlm $((C1 - C0))) XLM (refund $(xlm "$REFUND"))"
row "Payout and agent received (cancellation fee)" "$(xlm $((P1 - P0 + A1 - A0))) XLM"
row "Stage 0" "Still delivered and held: it follows its own rules"
# The client signs the cancellation, so its gain is the refund less the network fee (under 1 XLM).
(( P1 - P0 + A1 - A0 == STAGE - REFUND && C1 - C0 <= REFUND && C1 - C0 > REFUND - 10000000 )) \
  || { say "Unexpected cancellation amounts"; exit 1; }

# ----- Done ----------------------------------------------------------------------

ELAPSED=$(( $(date +%s) - STARTED ))
printf '\nAll six stories completed in %ss.\n' "$ELAPSED" >>"$RECORD"
cp "$RECORD" docs/DEMO-RUN.md
say ""
say "All six stories completed in ${ELAPSED}s. Record written to docs/DEMO-RUN.md"
