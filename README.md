<p align="left">
  <img src="frontend/public/logo.svg" alt="SentinelChain logo" width="260" />
</p>

# SentinelChain — AI CCTV Incident Detection & Blockchain Evidence System

An end-to-end, multi-page security operations prototype combining **OpenCV + YOLOv8** detection, **human-in-the-loop verification**, **PostgreSQL** (with SQLite local fallback) for metadata and analytics, **Hyperledger Fabric 2.5** chaincode (with a tamper-evident local hash-chained ledger fallback) for SHA-256 chain of custody, and a **React + Vite + Leaflet** Chennai GIS hotspot command center.

> **Disclaimer:** Automated AI detections only flag candidate events for human review and are never proof of crime. Police dispatch alerts are **simulated**. No private or unauthorized CCTV cameras are accessed.

## Application Pages (9 Dedicated Workspaces)

| Section | Page | Route | Capabilities |
|---|---|---|---|
| **Operations** | Command Center | `#/` | KPI snapshot, hotspot map preview, priority triage queue, persisted simulated police dispatch alerts with Acknowledge |
| | Live Alert Triage | `#/alerts` | Multi-facet search/filters, severity scoring (`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`), sort (`newest`/`severity`/`confidence`/`oldest`), bulk triage checkboxes, CSV export, video Evidence Modal (MP4 playback, edit/delete, SHA-256 verify, Copy Proof, JSON report, print) |
| | Live Feeds (TN) | `#/live-feeds` | Public camera hubs across Tamil Nadu (Chennai, Madurai, Coimbatore, Kanyakumari, Ooty, Trichy, Rameswaram), real open-source playable MP4 test clips (Intel IoT DevKit), one-click queue for verification, and YouTube Live embed viewer |
| | Hotspot Map & GIS | `#/map` | Centered on **Chennai (18 cameras across 16 areas)** with **Street, Satellite, Hybrid (Esri Imagery + Transportation + Places), Dark GIS, and Light Minimal** layers (zero API key required), heat radius/blur sliders, 650m coverage rings, labels, search, fullscreen, scale bar, and live cursor coordinates |
| **Intelligence & Audit** | Analytics & Reports | `#/analytics` | Triage accuracy/false-alarm rates, AI confidence & severity bands, dispatch ACK time, 24h UTC peak-hour chart, per-camera reliability table, and filtered CSV exports |
| | Blockchain Ledger | `#/ledger` | World state, append-only block explorer (`prev_hash → block_hash`), and one-click **Audit All Evidence** batch SHA-256 tamper scanner |
| **Administration** | Camera Registry | `#/cameras` | Full CRUD for the 18 Chennai CCTV cameras (add, edit, status toggle, delete guarded against linked incidents) |
| | Simulator & Detector | `#/simulator` | Interactive simulated alert trigger, **real binary video upload** (`.mp4/.webm/.mov/.avi/.txt`, up to 50 MB), and copy-ready YOLOv8 CLI commands |
| | System & Settings | `#/settings` | Theme (`Dark`, `Light`, `Midnight`, `High Contrast`), Language (`EN`, `HI`, `KN`, `TA`, `ES`), Time Zone (`IST`, `UTC`, `LDN`, `ET`, `PT`, `SGT`, `JST`), persisted reviewer ID, chime toggle, diagnostics, and demo reset/reseed |

Press **`Ctrl+K`** (or click **Search · Ctrl+K**) anywhere in the app for the global Command Palette.

## Project Layout

```text
CCTV/
├── backend/
│   ├── app.py                        # FastAPI API (CRUD, bulk, upload, SSE, audit, analytics)
│   ├── config.py                     # Environment-driven config (.env)
│   ├── camera/
│   │   ├── cameras.json              # 18 Chennai cameras across 16 areas
│   │   └── tamilnadu_sources.json    # Curated public hubs & open-source MP4 metadata
│   ├── database/
│   │   ├── schema.sql                # PostgreSQL schema (cameras, incidents, history, police_alerts)
│   │   └── db.py                     # Unified PostgreSQL / SQLite repository
│   ├── blockchain/fabric_client.py   # Hyperledger Fabric 2.5 CLI + local hash-chained ledger
│   ├── detectors/
│   │   ├── heuristics.py             # Fight (IoU), fall (aspect ratio), crowd heuristics
│   │   └── detect.py                 # OpenCV + YOLOv8 stream/file detector
│   ├── utils/
│   │   ├── events.py                 # Zero-dependency SSE broadcaster
│   │   ├── hashing.py                # Streaming SHA-256 helpers
│   │   └── generate_sample_video.py  # Synthetic MP4 generator
│   └── tests/test_api.py             # End-to-end automated unit & ASGI integration tests
├── frontend/                         # React + Vite + Leaflet.heat multi-page SOC app
│   └── src/
│       ├── pages/                    # CommandCenter, LiveFeeds, Map, Analytics, Simulator, Settings
│       ├── components/               # HotspotMap, IncidentTable, DetailModal, LedgerView, CamerasView, CommandPalette
│       ├── preferences.js            # Themes, i18n (5 languages), time zone formatting
│       └── index.css                 # Monochrome enterprise button UI + 4 theme palettes
├── infra/
│   ├── docker-compose.yaml           # PostgreSQL + Backend + Frontend stack
│   └── fabric/                       # Fabric 2.5 Node.js chaincode & WSL2 scripts
├── data/                             # Local DB, raw videos & incident clips (gitignored)
└── docs/                             # architecture.md & windows-wsl2-setup.md
```

## Quick Start (Local Demo Mode)

Works out-of-the-box on Windows with SQLite + local hash-chained audit ledger:

```powershell
# Terminal 1 — FastAPI backend
python -m uvicorn backend.app:app --reload --host 0.0.0.0 --port 8000

# Terminal 2 — React + Leaflet dashboard
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** (API docs at `http://localhost:8000/docs`).

## Automated Verification

```powershell
python -m unittest discover -s backend/tests -v
cd frontend; npm run build
```

## Switching to Live PostgreSQL + Hyperledger Fabric 2.5 (WSL2 + Docker)

See [docs/windows-wsl2-setup.md](docs/windows-wsl2-setup.md) for full Phase 1–5 setup commands, then update `.env`:

```env
DB_BACKEND=postgres
POSTGRES_DSN=postgresql://cctvuser:changeme_local_only@localhost:5432/incidentdb
LEDGER_BACKEND=fabric
FABRIC_USE_WSL=true
```

## Running the Live YOLOv8 Detector (Phase 3)

```powershell
python -m pip install opencv-python ultralytics torch requests
python -m backend.detectors.detect --source data/raw_videos/sample_street_cam.mp4 --camera-id CAM-01 --model models/yolov8n.pt
```
