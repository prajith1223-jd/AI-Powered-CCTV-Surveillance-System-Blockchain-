# Windows + WSL2 + Docker + Hyperledger Fabric Setup (Phases 1 & 5)

## 1. Enable WSL2 & Docker Desktop

1. Open **Turn Windows features on or off** and enable:
   - **Windows Subsystem for Linux**
   - **Virtual Machine Platform**
2. Reboot if prompted.
3. Install **Ubuntu 22.04** from the Microsoft Store and confirm WSL2:
   ```powershell
   wsl --set-default-version 2
   wsl --status
   ```
4. Install **Docker Desktop for Windows** and enable **Use the WSL 2 based engine** plus WSL integration for `Ubuntu-22.04`.

## 2. Install Language Runtimes in WSL2 (Ubuntu)

```bash
sudo apt update
sudo apt install -y python3 python3-pip nodejs npm git jq curl
```

Confirm versions:
- Python 3.10+
- Node.js 16+ (recommended 18 or 20 LTS)
- Docker accessible from inside WSL2 (`docker ps`)

## 3. Install & Start Hyperledger Fabric 2.5

From inside this repo directory in WSL2:

```bash
# Downloads Fabric 2.5.9 binaries, fabric-samples, and Docker images into ~/fabric
bash infra/fabric/scripts/setup_fabric.sh

# Launches 2-org test-network + Certificate Authorities + channel 'mychannel'
bash infra/fabric/scripts/start_network.sh

# Copies infra/fabric/chaincode/incident, installs deps, and deploys chaincode 'incident'
bash infra/fabric/scripts/deploy_cc.sh

# Smoke test: recordIncident -> queryIncident -> updateStatus -> verifyVideoHash -> getIncidentHistory
bash infra/fabric/scripts/test_cc.sh
```

## 4. Start PostgreSQL

Option A — Docker Compose (recommended):
```powershell
docker compose -f infra/docker-compose.yaml up -d postgres
```

Option B — Standalone Docker container:
```powershell
docker run --name cctv-postgres -e POSTGRES_USER=cctvuser -e POSTGRES_PASSWORD=yourpw -e POSTGRES_DB=incidentdb -p 5432:5432 -d postgres:16-alpine
```

## 5. Switch Backend to Live PostgreSQL + Fabric

Edit `.env` in the repo root:
```env
DB_BACKEND=postgres
POSTGRES_DSN=postgresql://cctvuser:yourpw@localhost:5432/incidentdb
LEDGER_BACKEND=fabric
FABRIC_USE_WSL=true
FABRIC_CHANNEL=mychannel
FABRIC_CHAINCODE=incident
```

Install `psycopg2-binary` if running FastAPI directly on the host:
```powershell
pip install psycopg2-binary
```

## 6. Security Notes for Production (Phase 10)

- Never run real CCTV deployments with default passwords (`changeme_local_only`).
- Add OAuth2/JWT authentication and RBAC so only authorized reviewers can call `PUT /incidents/{id}/status`.
- Assign separate Hyperledger Fabric MSP identities for Police, Forensics, and CCTV Operations organizations.
- Encrypt off-chain evidence storage at rest and serve clips over TLS.
