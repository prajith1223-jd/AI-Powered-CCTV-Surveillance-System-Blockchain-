#!/usr/bin/env bash
# Phase 5: Copy and deploy the 'incident' Node.js chaincode to the Fabric test-network.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_CC_DIR="$(cd "$SCRIPT_DIR/../chaincode/incident" && pwd)"
TEST_NET="${FABRIC_NETWORK_PATH:-$HOME/fabric/fabric-samples/test-network}"
CHANNEL="${FABRIC_CHANNEL:-mychannel}"
CC_NAME="${FABRIC_CHAINCODE:-incident}"
TARGET_CC_DIR="$TEST_NET/../chaincode/incident"

mkdir -p "$TARGET_CC_DIR"
rm -rf "${TARGET_CC_DIR:?}/"*
cp -r "$REPO_CC_DIR/"* "$TARGET_CC_DIR/"

cd "$TARGET_CC_DIR"
npm install --omit=dev

cd "$TEST_NET"
./network.sh deployCC -c "$CHANNEL" -ccn "$CC_NAME" -ccp "$TARGET_CC_DIR" -ccl javascript

echo "Chaincode '${CC_NAME}' deployed to channel '${CHANNEL}'."
