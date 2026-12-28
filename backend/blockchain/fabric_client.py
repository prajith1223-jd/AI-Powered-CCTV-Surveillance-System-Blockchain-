"""Blockchain ledger client supporting Hyperledger Fabric 2.5 CLI and local hash-chained audit ledger."""

from __future__ import annotations

import json
import logging
import shlex
import subprocess
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.config import Settings
from backend.utils.hashing import sha256_text

logger = logging.getLogger(__name__)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class LedgerClient:
    """Writes and queries tamper-evident incident metadata on Fabric or local hash-chained ledger."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.backend = settings.ledger_backend
        self._lock = threading.Lock()

        if self.backend == "local":
            self._ledger_path: Path = settings.local_ledger_path
            self._ledger_path.parent.mkdir(parents=True, exist_ok=True)
            if not self._ledger_path.is_file():
                self._write_local_store({"chain": [], "state": {}})
            logger.info("Using local hash-chained audit ledger at %s (Fabric fallback mode).", self._ledger_path)
        elif self.backend == "fabric":
            logger.info(
                "Using Hyperledger Fabric CLI backend (channel=%s, chaincode=%s, wsl=%s).",
                settings.fabric_channel,
                settings.fabric_chaincode,
                settings.fabric_use_wsl,
            )
        else:
            raise ValueError(f"Unsupported LEDGER_BACKEND: {self.backend!r}. Use 'local' or 'fabric'.")

    # ------------------------------------------------------------------ #
    # Public API
    # ------------------------------------------------------------------ #

    def record_incident(
        self,
        *,
        incident_id: str | int,
        camera_id: str,
        timestamp: str,
        incident_type: str,
        ai_score: float,
        video_hash: str,
    ) -> dict[str, Any]:
        iid = str(incident_id)
        if self.backend == "fabric":
            return self._fabric_invoke(
                "recordIncident",
                [iid, camera_id, timestamp, incident_type, f"{ai_score:.4f}", video_hash],
            )
        return self._local_record_incident(iid, camera_id, timestamp, incident_type, ai_score, video_hash)

    def update_status(self, *, incident_id: str | int, new_status: str, authority: str) -> dict[str, Any]:
        iid = str(incident_id)
        if self.backend == "fabric":
            return self._fabric_invoke("updateStatus", [iid, new_status, authority])
        return self._local_update_status(iid, new_status, authority)

    def query_incident(self, incident_id: str | int) -> dict[str, Any] | None:
        iid = str(incident_id)
        if self.backend == "fabric":
            return self._fabric_query("queryIncident", [iid])
        store = self._read_local_store()
        return store["state"].get(iid)

    def reset_local_ledger(self) -> bool:
        """Reset local JSON ledger (demo/testing only). Live Hyperledger Fabric is immutable."""
        if self.backend != "local":
            return False
        with self._lock:
            self._write_local_store({"chain": [], "state": {}})
        return True

    def list_entries(self) -> dict[str, Any]:
        """Return all ledger records and chain-integrity verification status."""
        if self.backend == "fabric":
            result = self._fabric_query("queryAllIncidents", [])
            entries = result if isinstance(result, list) else []
            return {
                "backend": "fabric",
                "simulated": False,
                "chain_valid": True,
                "block_count": len(entries),
                "state": {str(e.get("id")): e for e in entries if isinstance(e, dict)},
                "chain": [],
            }
        store = self._read_local_store()
        chain_valid, broken_at = self._verify_local_chain(store["chain"])
        return {
            "backend": "local",
            "simulated": True,
            "chain_valid": chain_valid,
            "broken_at_block": broken_at,
            "block_count": len(store["chain"]),
            "state": store["state"],
            "chain": store["chain"],
        }

    # ------------------------------------------------------------------ #
    # Local Hash-Chained Ledger (offline / demo fallback)
    # ------------------------------------------------------------------ #

    def _read_local_store(self) -> dict[str, Any]:
        if not self._ledger_path.is_file():
            return {"chain": [], "state": {}}
        return json.loads(self._ledger_path.read_text(encoding="utf-8"))

    def _write_local_store(self, data: dict[str, Any]) -> None:
        tmp = self._ledger_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        tmp.replace(self._ledger_path)

    @staticmethod
    def _compute_block_hash(block: dict[str, Any]) -> str:
        canonical = json.dumps(
            {
                "index": block["index"],
                "tx_id": block["tx_id"],
                "timestamp": block["timestamp"],
                "action": block["action"],
                "payload": block["payload"],
                "prev_hash": block["prev_hash"],
            },
            sort_keys=True,
        )
        return sha256_text(canonical)

    @classmethod
    def _verify_local_chain(cls, chain: list[dict[str, Any]]) -> tuple[bool, int | None]:
        prev_hash = "0" * 64
        for block in chain:
            if block.get("prev_hash") != prev_hash:
                return False, block.get("index")
            expected = cls._compute_block_hash(block)
            if block.get("block_hash") != expected:
                return False, block.get("index")
            prev_hash = expected
        return True, None

    def _append_local_block(self, action: str, payload: dict[str, Any], state_id: str, new_state: dict[str, Any]) -> str:
        with self._lock:
            store = self._read_local_store()
            chain: list[dict[str, Any]] = store["chain"]
            prev_hash = chain[-1]["block_hash"] if chain else "0" * 64
            tx_id = f"local-{uuid.uuid4().hex[:16]}"
            block: dict[str, Any] = {
                "index": len(chain),
                "tx_id": tx_id,
                "timestamp": _utc_now_iso(),
                "action": action,
                "payload": payload,
                "prev_hash": prev_hash,
            }
            block["block_hash"] = self._compute_block_hash(block)
            chain.append(block)
            store["state"][state_id] = new_state
            self._write_local_store(store)
            return tx_id

    def _local_record_incident(
        self,
        incident_id: str,
        camera_id: str,
        timestamp: str,
        incident_type: str,
        ai_score: float,
        video_hash: str,
    ) -> dict[str, Any]:
        record = {
            "id": incident_id,
            "cameraId": camera_id,
            "timestamp": timestamp,
            "category": incident_type,
            "aiScore": f"{ai_score:.4f}",
            "videoHash": video_hash,
            "status": "PENDING",
            "authority": "AI_System",
            "updatedAt": _utc_now_iso(),
        }
        tx_id = self._append_local_block("recordIncident", record, incident_id, record)
        return {"ok": True, "tx_id": tx_id, "backend": "local", "simulated": True, "record": record}

    def _local_update_status(self, incident_id: str, new_status: str, authority: str) -> dict[str, Any]:
        store = self._read_local_store()
        existing = store["state"].get(incident_id)
        if not existing:
            return {"ok": False, "error": f"Incident {incident_id} not found on local ledger", "backend": "local"}
        updated = dict(existing)
        updated["status"] = new_status
        updated["authority"] = authority
        updated["updatedAt"] = _utc_now_iso()
        tx_id = self._append_local_block(
            "updateStatus",
            {"id": incident_id, "newStatus": new_status, "authority": authority},
            incident_id,
            updated,
        )
        return {"ok": True, "tx_id": tx_id, "backend": "local", "simulated": True, "record": updated}

    # ------------------------------------------------------------------ #
    # Hyperledger Fabric 2.5 CLI Adapter (real permissioned ledger)
    # ------------------------------------------------------------------ #

    def _fabric_env_prefix(self) -> str:
        net = self.settings.fabric_network_path
        return (
            f"cd {net} && "
            f"export PATH={net}/../bin:$PATH && "
            f"export FABRIC_CFG_PATH={net}/../config/ && "
            "export CORE_PEER_TLS_ENABLED=true && "
            "export CORE_PEER_LOCALMSPID=Org1MSP && "
            f"export CORE_PEER_TLS_ROOTCERT_FILE={net}/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt && "
            f"export CORE_PEER_MSPCONFIGPATH={net}/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp && "
            f"export CORE_PEER_ADDRESS={self.settings.fabric_peer_address} && "
            f"export ORDERER_CA={net}/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem && "
            f"export PEER0_ORG1_CA={net}/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt && "
            f"export PEER0_ORG2_CA={net}/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt"
        )

    def _run_fabric_shell(self, shell_cmd: str) -> subprocess.CompletedProcess[str]:
        full_cmd = f"{self._fabric_env_prefix()} && {shell_cmd}"
        cmd = ["wsl", "bash", "-lc", full_cmd] if self.settings.fabric_use_wsl else ["bash", "-lc", full_cmd]
        return subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)

    def _fabric_invoke(self, fn_name: str, args: list[str]) -> dict[str, Any]:
        payload = json.dumps({"function": fn_name, "Args": args})
        shell_cmd = (
            f"peer chaincode invoke "
            f"-o {shlex.quote(self.settings.fabric_orderer_address)} "
            f"--ordererTLSHostnameOverride {shlex.quote(self.settings.fabric_orderer_hostname)} "
            f"--tls --cafile \"$ORDERER_CA\" "
            f"-C {shlex.quote(self.settings.fabric_channel)} "
            f"-n {shlex.quote(self.settings.fabric_chaincode)} "
            f"--peerAddresses {shlex.quote(self.settings.fabric_peer_address)} --tlsRootCertFiles \"$PEER0_ORG1_CA\" "
            f"--peerAddresses localhost:9051 --tlsRootCertFiles \"$PEER0_ORG2_CA\" "
            f"--waitForEvent "
            f"-c {shlex.quote(payload)}"
        )
        proc = self._run_fabric_shell(shell_cmd)
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout).strip()
            logger.error("Fabric invoke %s failed: %s", fn_name, err)
            return {"ok": False, "error": err, "backend": "fabric", "simulated": False}
        tx_id = f"fabric-{uuid.uuid4().hex[:16]}"
        return {"ok": True, "tx_id": tx_id, "backend": "fabric", "simulated": False, "raw": proc.stdout.strip()}

    def _fabric_query(self, fn_name: str, args: list[str]) -> Any:
        payload = json.dumps({"Args": [fn_name, *args]})
        shell_cmd = (
            f"peer chaincode query "
            f"-C {shlex.quote(self.settings.fabric_channel)} "
            f"-n {shlex.quote(self.settings.fabric_chaincode)} "
            f"-c {shlex.quote(payload)}"
        )
        proc = self._run_fabric_shell(shell_cmd)
        if proc.returncode != 0:
            logger.warning("Fabric query %s failed: %s", fn_name, (proc.stderr or proc.stdout).strip())
            return None
        out = proc.stdout.strip()
        if not out:
            return None
        try:
            return json.loads(out)
        except json.JSONDecodeError:
            return {"raw": out}
