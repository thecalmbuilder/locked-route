#!/usr/bin/env bash
# Builds the contract wasm the way every release is built, so anyone with
# Docker can rebuild a release and get the same bytes.
#
#   scripts/build-release.sh [SOURCE_DIR]    default: the repository root
#
# The build runs inside the official Stellar CLI image, pinned by digest, with
# the dependency versions locked by Cargo.lock. It embeds two kinds of contract
# meta: SEP-55 (`source_repo`, which lets explorers find this repository's build
# attestation) and SEP-58 (`bldimg` and `bldopt`, which say how to rebuild).
# Prints the wasm path and its SHA-256, which is the hash the network records.
set -euo pipefail

IMAGE="docker.io/stellar/stellar-cli:30.0.1@sha256:889575d3764d55e3301bef4eefefe073105e8585eddad313027cb92074ec37bb"
MANIFEST="contracts/locked_route/Cargo.toml"
SOURCE_REPO="github:thecalmbuilder/locked-route"

SRC="$(cd "${1:-$(dirname "$0")/..}" && pwd)"
command -v docker >/dev/null || { echo "Docker not found. It is needed to rebuild a release." >&2; exit 1; }

# Use the image's own toolchain. Otherwise rust-toolchain.toml would make rustup
# switch toolchains inside the container and the image pin would mean nothing.
TOOLCHAIN=$(docker run --rm --entrypoint rustup "$IMAGE" default | cut -d' ' -f1)

# Run as the calling user so the build can write into the mounted source, with
# Cargo's cache and HOME at fixed paths inside the container, so every machine
# compiles from the same paths.
docker run --rm -v "$SRC:/source" \
  --user "$(id -u):$(id -g)" -e HOME=/tmp -e CARGO_HOME=/tmp/cargo \
  -e RUSTUP_TOOLCHAIN="$TOOLCHAIN" "$IMAGE" \
  contract build \
  --manifest-path="$MANIFEST" \
  --locked \
  --meta source_repo="$SOURCE_REPO" \
  --meta bldimg="$IMAGE" \
  --meta bldopt=--manifest-path="$MANIFEST" \
  --meta bldopt=--locked >&2

WASM="$SRC/target/wasm32v1-none/release/locked_route.wasm"
echo "$WASM"
sha256sum "$WASM" | cut -d' ' -f1
