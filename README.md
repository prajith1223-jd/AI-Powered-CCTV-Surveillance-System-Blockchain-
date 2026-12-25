# SentinelChain — AI CCTV Incident Detection & Blockchain Evidence System

An end-to-end prototype combining **OpenCV + YOLOv8** real-time person/incident detection, **human-in-the-loop police verification**, **PostgreSQL** (with SQLite local fallback) for bulk metadata and analytics, **Hyperledger Fabric 2.5** permissioned blockchain chaincode (with a local hash-chained audit ledger fallback) for tamper-evident evidence hashes, and a **React + Vite + Leaflet** crime-hotspot dashboard.

> **Disclaimer:** Automated AI detections only flag candidate events for human review. They are never proof of crime. Police alerts in this project are **simulated**.

## Project Layout

```text
CCTV/
├── backend/
│   ├── app.py                     # FastAPI REST API + simulated alerts + tamper check
│   ├── config.py                  # Environment-driven config (.env)
│   ├── requirements.txt           # Python dependencies
│   ├── camera/cameras.json        # Camera registry with lat/lng coordinates
│   ├── database/
│   │   ├── schema.sql             # PostgreSQL schema (Phase 4)
│   │   └── db.py                  # Unified PostgreSQL / SQLite repository
│   ├── blockchain/fabric_client.py# Hyperledger Fabric 2.5 CLI + local hash-chained ledger
│   ├── detectors/
│   │   ├── heuristics.py          # Fight (IoU), fall (aspect ratio), crowd heuristics
│   │   └── detect.py              # OpenCV + YOLOv8 stream/file detector
│   ├── utils/
│   │   ├── hashing.py             # Streaming SHA-256 helpers
│   │   └── generate_sample_video.py # Synthetic harmless MP4 generator
│   └── tests/test_api.py          # End-to-end unit & API verification suite
├── frontend/                      # React + Vite + Leaflet.heat dashboard
├── infra/
│   ├── docker-compose.yaml        # PostgreSQL + Backend + Frontend stack
│   ├── Dockerfile.backend
│   ├── Dockerfile.frontend
│   └── fabric/
│       ├── chaincode/incident/    # Hyperledger Fabric 2.5 Node.js chaincode
│       └── scripts/               # WSL2 install, start, deploy & smoke-test scripts
├── data/
│   ├── raw_videos/                # Input sample videos
│   └── incident_clips/            # Saved evidence clips
├── models/                        # YOLOv8 weights (e.g. yolov8n.pt)
└── docs/
    ├── architecture.md
    └── windows-wsl2-setup.md
```

## Quick Start (Instant Local Demo Mode)

Works immediately on Windows using SQLite + local hash-chained audit ledger (no WSL2/Fabric required to explore the UI and API):

1. **Copy environment template (optional — defaults already select local mode):**
   ```powershell
   copy .env.example .env
   ```

2. **Start the FastAPI backend:**
   ```powershell
   uvicorn backend.app:app --reload --host 0.0.0.0 --port 8000
   ```
   Open interactive API docs at `http://localhost:8000/docs`.

3. **Start the React + Leaflet dashboard (in a second terminal):**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173` and click **Seed Demo Data** to populate sample incidents, hotspots, and ledger blocks.

4. **Run automated tests:**
   ```powershell
   python -m unittest discover -s backend/tests -v
   ```

## Full Mode: PostgreSQL + Hyperledger Fabric 2.5 (WSL2 + Docker)

See [docs/windows-wsl2-setup.md](docs/windows-wsl2-setup.md) for the complete Phase 1–5 walkthrough. Short summary:

```bash
# Inside WSL2 (Ubuntu)
bash infra/fabric/scripts/setup_fabric.sh
bash infra/fabric/scripts/start_network.sh
bash infra/fabric/scripts/deploy_cc.sh
bash infra/fabric/scripts/test_cc.sh
```

Then update `.env`:
```env
DB_BACKEND=postgres
POSTGRES_DSN=postgresql://cctvuser:yourpw@localhost:5432/incidentdb
LEDGER_BACKEND=fabric
```

Or run PostgreSQL, backend, and frontend with Docker Compose:
```powershell
docker compose -f infra/docker-compose.yaml up --build
```

## Running the YOLOv8 Detector (Phase 3)

Install CV dependencies:
```powershell
pip install opencv-python ultralytics torch requests
```

Generate a synthetic harmless test clip and scan it:
```powershell
python -m backend.utils.generate_sample_video --out data/raw_videos/synthetic_demo.mp4
python -m backend.detectors.detect --source data/raw_videos/synthetic_demo.mp4 --camera-id CAM-01
```
(Replace `--source` with a staged non-sensitive test clip or RTSP stream URL for real YOLOv8 person detections.)
