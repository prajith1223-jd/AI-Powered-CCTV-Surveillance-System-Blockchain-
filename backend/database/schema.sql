-- PostgreSQL Schema for AI CCTV Incident Detection & Chain-of-Custody System
-- Use PostgreSQL for bulk metadata, fast queries, and hotspot analytics.
-- Use Hyperledger Fabric for shared tamper-evident evidence hashes & audit trail.

CREATE TABLE IF NOT EXISTS cameras (
    camera_id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    area VARCHAR(100) NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    rtsp_url TEXT,
    status VARCHAR(20) DEFAULT 'ONLINE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS incidents (
    incident_id SERIAL PRIMARY KEY,
    camera_id VARCHAR(50) NOT NULL REFERENCES cameras(camera_id),
    timestamp TIMESTAMPTZ NOT NULL,
    incident_type VARCHAR(50) NOT NULL,
    ai_confidence DOUBLE PRECISION NOT NULL CHECK (ai_confidence >= 0.0 AND ai_confidence <= 1.0),
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'UNDER_INVESTIGATION', 'VERIFIED', 'FALSE_ALARM')),
    description TEXT DEFAULT '',
    video_path TEXT NOT NULL,
    video_hash CHAR(64) NOT NULL,
    ledger_tx_id VARCHAR(128),
    ledger_backend VARCHAR(20) DEFAULT 'local',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_incidents_camera_id ON incidents(camera_id);
CREATE INDEX IF NOT EXISTS idx_incidents_timestamp ON incidents(timestamp DESC);

CREATE TABLE IF NOT EXISTS incident_history (
    history_id SERIAL PRIMARY KEY,
    incident_id INT NOT NULL REFERENCES incidents(incident_id) ON DELETE CASCADE,
    status VARCHAR(30) NOT NULL,
    notes TEXT DEFAULT '',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by VARCHAR(80) NOT NULL,
    ledger_tx_id VARCHAR(128)
);

CREATE INDEX IF NOT EXISTS idx_incident_history_incident_id ON incident_history(incident_id);

CREATE TABLE IF NOT EXISTS police_alerts (
    alert_id SERIAL PRIMARY KEY,
    incident_id INT NOT NULL REFERENCES incidents(incident_id) ON DELETE CASCADE,
    camera_id VARCHAR(50) NOT NULL,
    message TEXT NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'HIGH',
    status VARCHAR(20) NOT NULL DEFAULT 'DISPATCHED'
        CHECK (status IN ('DISPATCHED', 'ACKNOWLEDGED')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    acknowledged_by VARCHAR(80),
    acknowledged_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_police_alerts_status ON police_alerts(status);
