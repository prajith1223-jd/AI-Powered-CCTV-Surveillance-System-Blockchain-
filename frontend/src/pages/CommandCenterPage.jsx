import React, { useState } from 'react';
import HotspotMap from '../components/HotspotMap.jsx';

export default function CommandCenterPage({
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
  const [panelTab, setPanelTab] = useState('pending');

  const counts = summary?.by_status || { PENDING: 0, UNDER_INVESTIGATION: 0, VERIFIED: 0, FALSE_ALARM: 0 };
  const pendingItems = incidents.filter((i) => i.status === 'PENDING').slice(0, 6);
  const openAlerts = alerts.filter((a) => a.status === 'DISPATCHED').slice(0, 6);
  const onlineCams = cameras.filter((c) => (c.status || 'ONLINE') === 'ONLINE').length;

  return (
    <div>
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">{t.kpi.pendingReview}</div>
          <div className="kpi-value">{counts.PENDING}</div>
          <div className="kpi-meta">{summary?.total_incidents ?? 0} total flagged</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{t.kpi.verified}</div>
          <div className="kpi-value">{counts.VERIFIED}</div>
          <div className="kpi-meta">{counts.UNDER_INVESTIGATION} under investigation</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{t.kpi.activeZones}</div>
          <div className="kpi-value">{hotspots.length}</div>
          <div className="kpi-meta">Chennai verified hotspots</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">{t.kpi.camerasOnline}</div>
          <div className="kpi-value">{onlineCams} / {cameras.length}</div>
          <div className="kpi-meta">{openAlerts.length} unacknowledged dispatch alert(s)</div>
        </div>
      </section>

      <div className="overview-split">
        <HotspotMap
          hotspots={hotspots}
          cameras={cameras}
          height={420}
          baseStyle={mapStyle}
          onBaseStyleChange={setMapStyle}
          title="Chennai Hotspot Map"
          subtitle="Verified and under-investigation incidents only"
        />

        <div className="card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="card-header">
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${panelTab === 'pending' ? 'active' : ''}`}
                onClick={() => setPanelTab('pending')}
              >
                Pending ({pendingItems.length})
              </button>
              <button
                type="button"
                className={`seg-btn ${panelTab === 'dispatch' ? 'active' : ''}`}
                onClick={() => setPanelTab('dispatch')}
              >
                Dispatch ({openAlerts.length})
              </button>
              <button
                type="button"
                className={`seg-btn ${panelTab === 'activity' ? 'active' : ''}`}
                onClick={() => setPanelTab('activity')}
              >
                Activity
              </button>
            </div>

            <button className="btn sm" onClick={() => onNavigate(panelTab === 'dispatch' ? 'alerts' : 'alerts')}>
              View all
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            {panelTab === 'pending' && (
              pendingItems.length === 0 ? (
                <div className="empty-state">Queue clear — no incidents awaiting review.</div>
              ) : (
                pendingItems.map((inc) => (
                  <div key={inc.incident_id} className="activity-item">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>
                        <span className="mono">#{inc.incident_id}</span> · {inc.incident_type.replaceAll('_', ' ')}
                      </div>
                      <div className="card-sub">
                        {inc.camera_id} ({inc.camera_area}) · {Math.round(Number(inc.ai_confidence) * 100)}%
                      </div>
                    </div>
                    <div className="actions-cell">
                      <button className="btn sm" onClick={() => onSelectIncident(inc.incident_id, false)}>
                        Inspect
                      </button>
                      <button
                        className="btn sm primary"
                        disabled={busyId === inc.incident_id}
                        onClick={() => onSelectIncident(inc.incident_id, true)}
                      >
                        Verify
                      </button>
                    </div>
                  </div>
                ))
              )
            )}

            {panelTab === 'dispatch' && (
              openAlerts.length === 0 ? (
                <div className="empty-state">No unacknowledged simulated dispatch alerts.</div>
              ) : (
                openAlerts.map((al) => (
                  <div key={al.alert_id} className="activity-item">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>
                        <span className="mono">#{al.incident_id}</span> · {al.camera_id}
                      </div>
                      <div className="card-sub">{al.severity} · {al.message.replace('[SIMULATED POLICE ALERT] ', '').slice(0, 56)}…</div>
                    </div>
                    <button className="btn sm" onClick={() => onAcknowledgeAlert(al.alert_id)}>
                      Acknowledge
                    </button>
                  </div>
                ))
              )
            )}

            {panelTab === 'activity' && (
              liveEvents.length === 0 ? (
                <div className="empty-state">Listening for live SSE events…</div>
              ) : (
                liveEvents.slice(0, 8).map((ev, idx) => (
                  <div key={`${ev.time}-${idx}`} className="activity-item">
                    <span>{ev.label}</span>
                    <span className="card-sub mono">{ev.time}</span>
                  </div>
                ))
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
