#!/usr/bin/env bash
# Checks that the contract running on testnet was built from this repository:
# downloads the deployed wasm, rebuilds the release from a clean copy of the
# tagged source with scripts/build-release.sh, and compares the two hashes.
#
#   scripts/verify-build.sh [CONTRACT_ID] [GIT_REF]
#
# Defaults: the contract and release tag in deployments/testnet.json.
# Needs Docker, git and the Stellar CLI. Run it on Linux, macOS or WSL.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

json() { grep -o "\"$1\": *\"[^\"]*\"" deployments/testnet.json | sed 's/.*: *"\(.*\)"/\1/'; }
CID="${1:-$(json contract_id)}"
REF="${2:-$(json release_tag)}"
[ -n "$REF" ] || { echo "No release tag given and none in deployments/testnet.json." >&2; exit 1; }
command -v stellar >/dev/null || { echo "Stellar CLI not found." >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK" 2>/dev/null || true' EXIT

echo "Contract: $CID"
echo "Source:   $REF"

stellar contract fetch --id "$CID" --network testnet --out-file "$WORK/deployed.wasm"
DEPLOYED=$(sha256sum "$WORK/deployed.wasm" | cut -d' ' -f1)

# A clean export of the committed files, so local edits and line endings cannot
# change the result.
mkdir "$WORK/src"
git archive "$REF" | tar -x -C "$WORK/src"
REBUILT=$(scripts/build-release.sh "$WORK/src" | tail -n 1)

echo "Deployed wasm: $DEPLOYED"
echo "Rebuilt wasm:  $REBUILT"
if [ "$DEPLOYED" = "$REBUILT" ]; then
  echo "MATCH: the deployed contract is the build of $REF."
else
  echo "MISMATCH: the deployed contract is not the build of $REF." >&2
  exit 1
fi
