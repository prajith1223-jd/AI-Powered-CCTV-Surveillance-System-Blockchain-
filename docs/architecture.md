# Architecture & Data Responsibility

```mermaid
flowchart LR
    Cam["CCTV Video / RTSP / MP4"] --> Det["OpenCV + YOLOv8 Detector"]
    Det -->|"Save clip"| Clips["Off-Chain Storage\n(data/incident_clips)"]
    Det -->|"POST /incidents + SHA-256"| API["FastAPI Backend"]
    API -->|"Bulk metadata & analytics"| DB["PostgreSQL\n(SQLite fallback)"]
    API -->|"Evidence hash & status tx"| BC["Hyperledger Fabric 2.5\n(Local chain fallback)"]
    API -->|"Simulated alert"| Alert["Console / Toast Alert"]
    UI["React + Leaflet Dashboard"] -->|"Review / Verify / False Alarm"| API
    API -->|"GET /analytics/hotspots\n(VERIFIED only)"| UI
```

## PostgreSQL vs Hyperledger Fabric Boundary

| Data Type | Storage Layer | Why |
|---|---|---|
| Raw video / incident clips | Off-chain file storage (or encrypted object store in prod) | Video files are too large for databases or blockchains. |
| Incident records, camera coordinates, filters, hotspot aggregations | PostgreSQL (`incidents`, `incident_history`, `cameras`) | Fast indexing, SQL joins, and geospatial aggregation. |
| Evidence SHA-256 hash, timestamp, incident ID, status transitions, reviewer identity | Hyperledger Fabric (`incident` chaincode) | Immutable multi-organization chain of custody & tamper detection. |

## Tamper-Evidence Verification Flow

`GET /incidents/{id}/verify` compares three independent values:
1. **Disk SHA-256**: freshly computed from the evidence clip on disk.
2. **DB SHA-256**: stored when the incident was ingested.
3. **Ledger SHA-256**: retrieved from Hyperledger Fabric (or the hash-chained local fallback).

Any single-byte change to the clip file or database hash immediately triggers `tampered: true`.
