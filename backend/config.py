"""Centralized environment-driven configuration for the CCTV Incident System."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")


def _resolve_path(raw: str) -> Path:
    p = Path(raw)
    return p if p.is_absolute() else (PROJECT_ROOT / p).resolve()


def _parse_bool(val: str, default: bool = False) -> bool:
    if not val:
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    project_root: Path = PROJECT_ROOT

    # Database
    db_backend: str = field(default_factory=lambda: os.getenv("DB_BACKEND", "sqlite").strip().lower())
    sqlite_path: Path = field(default_factory=lambda: _resolve_path(os.getenv("SQLITE_PATH", "data/incidents.db")))
    postgres_dsn: str = field(
        default_factory=lambda: os.getenv(
            "POSTGRES_DSN", "postgresql://cctvuser:yourpw@localhost:5432/incidentdb"
        )
    )

    # Blockchain ledger
    ledger_backend: str = field(default_factory=lambda: os.getenv("LEDGER_BACKEND", "local").strip().lower())
    local_ledger_path: Path = field(
        default_factory=lambda: _resolve_path(os.getenv("LOCAL_LEDGER_PATH", "data/local_ledger.json"))
    )
    fabric_channel: str = field(default_factory=lambda: os.getenv("FABRIC_CHANNEL", "mychannel"))
    fabric_chaincode: str = field(default_factory=lambda: os.getenv("FABRIC_CHAINCODE", "incident"))
    fabric_orderer_address: str = field(default_factory=lambda: os.getenv("FABRIC_ORDERER_ADDRESS", "localhost:7050"))
    fabric_orderer_hostname: str = field(
        default_factory=lambda: os.getenv("FABRIC_ORDERER_HOSTNAME", "orderer.example.com")
    )
    fabric_peer_address: str = field(default_factory=lambda: os.getenv("FABRIC_PEER_ADDRESS", "localhost:7051"))
    fabric_use_wsl: bool = field(default_factory=lambda: _parse_bool(os.getenv("FABRIC_USE_WSL", "true"), True))
    fabric_network_path: str = field(
        default_factory=lambda: os.getenv("FABRIC_NETWORK_PATH", "~/fabric/fabric-samples/test-network")
    )

    # Storage & cameras
    raw_videos_dir: Path = field(default_factory=lambda: _resolve_path(os.getenv("RAW_VIDEOS_DIR", "data/raw_videos")))
    incident_clips_dir: Path = field(
        default_factory=lambda: _resolve_path(os.getenv("INCIDENT_CLIPS_DIR", "data/incident_clips"))
    )
    cameras_config_path: Path = field(
        default_factory=lambda: _resolve_path(os.getenv("CAMERAS_CONFIG_PATH", "backend/camera/cameras.json"))
    )

    # Server
    api_host: str = field(default_factory=lambda: os.getenv("API_HOST", "0.0.0.0"))
    api_port: int = field(default_factory=lambda: int(os.getenv("API_PORT", "8000")))
    cors_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(
            origin.strip()
            for origin in os.getenv(
                "CORS_ORIGINS", "http://localhost:3000,http://localhost:5173,http://127.0.0.1:5173"
            ).split(",")
            if origin.strip()
        )
    )


def get_settings() -> Settings:
    return Settings()
