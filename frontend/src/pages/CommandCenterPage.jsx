import React, { useState } from 'react';
import HotspotMap from '../components/HotspotMap.jsx';

export default function CommandCenterPage({
  health,
  summary,
  incidents,
  hotspots,
  cameras,
  alerts = [],
  liveEvents,
  t,
  busyId,
  onQuickStatus,
  onAcknowledgeAlert,
  onSelectIncident,
  onNavigate,
}) {
  const [mapStyle, setMapStyle] = useState('hybrid');
  const counts = summary?.by_status || {
    PENDING: 0,
    UNDER_INVESTIGATION: 0,
    VERIFIED: 0,
    FALSE_ALARM: 0,
  };
  const pendingItems = incidents.filter((i) => i.status === 'PENDING').slice(0, 5);
  const openAlerts = alerts.filter((a) => a.status === 'DISPATCHED').slice(0, 5);
  const onlineCams = cameras.filter((c) => (c.status || 'ONLINE') === 'ONLINE').length;

  return (
    <div>
      <p className="page-lead">
        Live operational snapshot across AI detections, human verification queue, verified hotspots, and blockchain audit status.
      </p>

      <section className="kpi-grid" style={{ marginTop: 0 }}>
        <div className="card">
          <div className="kpi-label">{t.kpi.totalFlagged}</div>
          <div className="kpi-value">{summary?.total_incidents ?? 0}</div>
        </div>
        <div className="card">
          <div className="kpi-label">{t.kpi.pendingReview}</div>
          <div className="kpi-value" style={{ color: 'var(--pending)' }}>{counts.PENDING}</div>
        </div>
        <div className="card">
          <div className="kpi-label">{t.kpi.verified}</div>
          <div className="kpi-value" style={{ color: 'var(--verified)' }}>{counts.VERIFIED}</div>
        </div>
        <div className="card">
          <div className="kpi-label">{t.kpi.activeZones}</div>
          <div className="kpi-value" style={{ color: 'var(--investigating)' }}>{hotspots.length}</div>
        </div>
        <div className="card">
          <div className="kpi-label">{t.kpi.camerasOnline}</div>
          <div className="kpi-value" style={{ color: 'var(--accent)' }}>
            {onlineCams}<span style={{ fontSize: '1rem', color: 'var(--muted)' }}>/{cameras.length}</span>
          </div>
        </div>
      </section>

      <div className="command-grid">
        <HotspotMap
          hotspots={hotspots}
          cameras={cameras}
          height={370}
          baseStyle={mapStyle}
          onBaseStyleChange={setMapStyle}
          title="Hotspot Map Preview"
          subtitle="Switch Street / Satellite / Hybrid or open Hotspot Map & GIS for full controls"
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <div>
                <h2>Priority Triage Queue</h2>
                <div className="card-sub">{pendingItems.length} pending shown</div>
              </div>
              <button className="btn" onClick={() => onNavigate('alerts')}>Open Queue</button>
            </div>

            {pendingItems.length === 0 ? (
              <div className="empty-state" style={{ padding: '18px 8px' }}>
                Queue is clear — no pending alerts awaiting verification.
              </div>
            ) : (
              pendingItems.map((inc) => (
                <div key={inc.incident_id} className="activity-item">
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      <span className="mono">#{inc.incident_id}</span> · {inc.incident_type.replaceAll('_', ' ')}
                    </div>
                    <div className="card-sub">
                      {inc.camera_id} ({inc.camera_area}) · {Math.round(Number(inc.ai_confidence) * 100)}% conf
                    </div>
                  </div>
                  <div className="actions-cell">
                    <button className="btn" style={{ padding: '4px 8px' }} onClick={() => onSelectIncident(inc.incident_id)}>
                      Inspect
                    </button>
                    <button
                      className="btn verify"
                      style={{ padding: '4px 8px' }}
                      disabled={busyId === inc.incident_id}
                      onClick={() => onQuickStatus(inc.incident_id, 'VERIFIED')}
                    >
                      Verify
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2>Police Dispatch Alerts (Simulated)</h2>
                <div className="card-sub">{openAlerts.length} unacknowledged</div>
              </div>
              <span className={`chip ${health?.ledger_chain_valid ? 'ok' : 'danger'}`}>
                {health?.ledger_chain_valid ? 'Chain OK' : 'Chain Alert'}
              </span>
            </div>

            {openAlerts.length === 0 ? (
              liveEvents.length === 0 ? (
                <div className="card-sub">
                  No open dispatch alerts. Trigger one from <strong>Simulator &amp; Detector</strong>.
                </div>
              ) : (
                liveEvents.slice(0, 4).map((ev, idx) => (
                  <div key={`${ev.time}-${idx}`} className="activity-item">
                    <span>{ev.label}</span>
                    <span className="card-sub mono">{ev.time}</span>
                  </div>
                ))
              )
            ) : (
              openAlerts.map((al) => (
                <div key={al.alert_id} className="activity-item">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>
                      <span className="mono">#{al.incident_id}</span> · {al.camera_id} ({al.severity})
                    </div>
                    <div className="card-sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {al.message.replace('[SIMULATED POLICE ALERT] ', '')}
                    </div>
                  </div>
                  <button
                    className="btn"
                    style={{ padding: '4px 9px', minHeight: 28 }}
                    onClick={() => onAcknowledgeAlert(al.alert_id)}
                  >
                    Acknowledge
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-header" style={{ marginBottom: 4 }}>
          <div>
            <h2>Quick Navigation</h2>
            <div className="card-sub">Jump directly to any workflow workspace</div>
          </div>
        </div>
        <div className="quick-link-grid">
          <button className="zone-card" onClick={() => onNavigate('alerts')}>
            <div style={{ fontWeight: 600 }}>Alert Triage Queue</div>
            <div className="card-sub">Review, filter &amp; export CSV</div>
          </button>
          <button className="zone-card" onClick={() => onNavigate('map')}>
            <div style={{ fontWeight: 600 }}>Hotspot GIS Map</div>
            <div className="card-sub">Full-screen layers &amp; zones</div>
          </button>
          <button className="zone-card" onClick={() => onNavigate('analytics')}>
            <div style={{ fontWeight: 600 }}>Analytics &amp; Reports</div>
            <div className="card-sub">Trends, peaks &amp; exports</div>
          </button>
          <button className="zone-card" onClick={() => onNavigate('ledger')}>
            <div style={{ fontWeight: 600 }}>Blockchain Audit</div>
            <div className="card-sub">Batch SHA-256 tamper scan</div>
          </button>
          <button className="zone-card" onClick={() => onNavigate('cameras')}>
            <div style={{ fontWeight: 600 }}>Camera Registry</div>
            <div className="card-sub">Manage fleet &amp; coordinates</div>
          </button>
          <button className="zone-card" onClick={() => onNavigate('simulator')}>
            <div style={{ fontWeight: 600 }}>Simulator &amp; Detector</div>
            <div className="card-sub">Trigger alerts &amp; YOLO CLI</div>
          </button>
        </div>
      </div>
    </div>
  );
}
