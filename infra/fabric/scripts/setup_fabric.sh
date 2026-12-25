#!/usr/bin/env bash
# Phase 1: Install Hyperledger Fabric v2.5.x samples, binaries, and Docker images inside WSL2 (Ubuntu).
set -euo pipefail

FABRIC_DIR="${HOME}/fabric"
FABRIC_VERSION="${1:-2.5.9}"
CA_VERSION="${2:-1.5.12}"

mkdir -p "$FABRIC_DIR"
cd "$FABRIC_DIR"

echo "Downloading Hyperledger Fabric ${FABRIC_VERSION} binaries, samples, and Docker images..."
curl -sSLO https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh
chmod +x install-fabric.sh
./install-fabric.sh -f "$FABRIC_VERSION" -c "$CA_VERSION" docker samples binary

echo "Done! Fabric test-network is located at: ${FABRIC_DIR}/fabric-samples/test-network"
