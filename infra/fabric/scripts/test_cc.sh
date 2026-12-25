#!/usr/bin/env bash
# Phase 5: Smoke-test the deployed 'incident' chaincode (record -> query -> update -> verify -> history).
set -euo pipefail

TEST_NET="${FABRIC_NETWORK_PATH:-$HOME/fabric/fabric-samples/test-network}"
CHANNEL="${FABRIC_CHANNEL:-mychannel}"
CC_NAME="${FABRIC_CHAINCODE:-incident}"

cd "$TEST_NET"
export PATH="${TEST_NET}/../bin:$PATH"
export FABRIC_CFG_PATH="${TEST_NET}/../config/"
export CORE_PEER_TLS_ENABLED=true
export CORE_PEER_LOCALMSPID="Org1MSP"
export CORE_PEER_TLS_ROOTCERT_FILE="${TEST_NET}/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt"
export CORE_PEER_MSPCONFIGPATH="${TEST_NET}/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp"
export CORE_PEER_ADDRESS=localhost:7051
export ORDERER_CA="${TEST_NET}/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem"
export PEER0_ORG1_CA="${TEST_NET}/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt"
export PEER0_ORG2_CA="${TEST_NET}/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt"

SAMPLE_HASH="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

echo "1) Recording INC-TEST-1..."
peer chaincode invoke -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com \
  --tls --cafile "$ORDERER_CA" -C "$CHANNEL" -n "$CC_NAME" \
  --peerAddresses localhost:7051 --tlsRootCertFiles "$PEER0_ORG1_CA" \
  --peerAddresses localhost:9051 --tlsRootCertFiles "$PEER0_ORG2_CA" \
  --waitForEvent \
  -c "{\"function\":\"recordIncident\",\"Args\":[\"INC-TEST-1\",\"CAM-01\",\"2026-12-24T10:30:00Z\",\"fight\",\"0.89\",\"${SAMPLE_HASH}\"]}"

echo "2) Querying INC-TEST-1..."
peer chaincode query -C "$CHANNEL" -n "$CC_NAME" -c '{"Args":["queryIncident","INC-TEST-1"]}'

echo "3) Updating status to VERIFIED..."
peer chaincode invoke -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com \
  --tls --cafile "$ORDERER_CA" -C "$CHANNEL" -n "$CC_NAME" \
  --peerAddresses localhost:7051 --tlsRootCertFiles "$PEER0_ORG1_CA" \
  --peerAddresses localhost:9051 --tlsRootCertFiles "$PEER0_ORG2_CA" \
  --waitForEvent \
  -c '{"function":"updateStatus","Args":["INC-TEST-1","VERIFIED","Officer_Rao"]}'

echo "4) Verifying video hash..."
peer chaincode query -C "$CHANNEL" -n "$CC_NAME" -c "{\"Args\":[\"verifyVideoHash\",\"INC-TEST-1\",\"${SAMPLE_HASH}\"]}"

echo "5) Querying full audit history..."
peer chaincode query -C "$CHANNEL" -n "$CC_NAME" -c '{"Args":["getIncidentHistory","INC-TEST-1"]}'
