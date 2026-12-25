#!/usr/bin/env bash
# Phase 5: Start the Hyperledger Fabric test-network and create channel 'mychannel'.
set -euo pipefail

TEST_NET="${FABRIC_NETWORK_PATH:-$HOME/fabric/fabric-samples/test-network}"
CHANNEL="${FABRIC_CHANNEL:-mychannel}"

cd "$TEST_NET"
./network.sh down || true
./network.sh up createChannel -c "$CHANNEL" -ca

echo "Fabric network is UP on channel '${CHANNEL}'."
