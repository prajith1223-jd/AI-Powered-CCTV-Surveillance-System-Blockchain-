import React from 'react';

const FILTERS = ['ALL', 'PENDING', 'UNDER_INVESTIGATION', 'VERIFIED', 'FALSE_ALARM'];

function formatTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export default function IncidentTable({
  incidents,
  filter,
  onFilterChange,
  reviewer,
  onReviewerChange,
  busyId,
  onQuickStatus,
  onSelectIncident,
}) {
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="toolbar">
        <div className="filter-pills">
          {FILTERS.map((f) => (
            <button
              key={f}
              className={`pill-btn ${filter === f ? 'active' : ''}`}
              onClick={() => onFilterChange(f)}
            >
              {f.replaceAll('_', ' ')}
            </button>
          ))}
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', color: 'var(--muted)' }}>
          Reviewer:
          <input
            className="input"
            value={reviewer}
            onChange={(e) => onReviewerChange(e.target.value)}
            placeholder="Officer_Name"
          />
        </label>
      </div>

      {incidents.length === 0 ? (
        <div className="empty-state">
          No incidents match this filter. Run the YOLOv8 detector or click <strong>Seed Demo Data</strong> in the header.
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Camera / Area</th>
                <th>Type</th>
                <th>AI Conf.</th>
                <th>Timestamp</th>
                <th>Status</th>
                <th>SHA-256</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((inc) => (
                <tr key={inc.incident_id}>
                  <td className="mono">#{inc.incident_id}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{inc.camera_id}</div>
                    <div className="card-sub">{inc.camera_area}</div>
                  </td>
                  <td style={{ textTransform: 'capitalize' }}>{inc.incident_type.replaceAll('_', ' ')}</td>
                  <td className="mono">{Math.round(Number(inc.ai_confidence) * 100)}%</td>
                  <td className="card-sub" style={{ whiteSpace: 'nowrap' }}>{formatTime(inc.timestamp)}</td>
                  <td>
                    <span className={`badge ${inc.status}`}>{inc.status.replaceAll('_', ' ')}</span>
                  </td>
                  <td className="mono" title={inc.video_hash}>
                    {String(inc.video_hash || '').slice(0, 10)}…
                  </td>
                  <td>
                    <div className="actions-cell">
                      <button className="btn" onClick={() => onSelectIncident(inc.incident_id)}>
                        Inspect
                      </button>
                      {inc.status !== 'VERIFIED' && (
                        <button
                          className="btn verify"
                          disabled={busyId === inc.incident_id}
                          onClick={() => onQuickStatus(inc.incident_id, 'VERIFIED')}
                        >
                          Verify
                        </button>
                      )}
                      {inc.status !== 'FALSE_ALARM' && (
                        <button
                          className="btn reject"
                          disabled={busyId === inc.incident_id}
                          onClick={() => onQuickStatus(inc.incident_id, 'FALSE_ALARM')}
                        >
                          False Alarm
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
