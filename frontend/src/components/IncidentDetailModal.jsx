import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDateTime } from '../preferences.js';

const TYPES = ['fight', 'snatching', 'fall', 'crowd_disturbance', 'intrusion'];

export default function IncidentDetailModal({
  incidentId,
  cameras = [],
  reviewer,
  timeZone,
  onClose,
  onStatusUpdated,
  onDeleted,
}) {
  const [incident, setIncident] = useState(null);
  const [integrity, setIntegrity] = useState(null);
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ camera_id: '', incident_type: '', description: '' });
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setIntegrity(null);
    setEditing(false);
    api
      .incident(incidentId)
      .then((data) => {
        if (!active) return;
        setIncident(data);
        setEditForm({
          camera_id: data.camera_id,
          incident_type: data.incident_type,
          description: data.description || '',
        });
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [incidentId]);

  const handleVerifyHash = async () => {
    setChecking(true);
    setError('');
    try {
      const res = await api.verifyIntegrity(incidentId);
      setIntegrity(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setChecking(false);
    }
  };

  const handleUpdate = async (newStatus) => {
    setSaving(true);
    setError('');
    try {
      await api.updateStatus(incidentId, newStatus, reviewer || 'Operator_1', notes);
      const refreshed = await api.incident(incidentId);
      setIncident(refreshed);
      setNotes('');
      onStatusUpdated(newStatus);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.editIncident(incidentId, { ...editForm, editor: reviewer || 'Operator_1' });
      const refreshed = await api.incident(incidentId);
      setIncident(refreshed);
      setEditing(false);
      onStatusUpdated('UPDATED');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const ok = window.confirm(
      `Delete incident #${incidentId} from the database?\n\nNote: Blockchain / hash-chained ledger blocks remain immutable for audit integrity.`
    );
    if (!ok) return;
    setSaving(true);
    setError('');
    try {
      await api.deleteIncident(incidentId);
      onDeleted?.(incidentId);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const lowerPath = incident?.video_path?.toLowerCase() || '';
  const isVideo = lowerPath.endsWith('.mp4') || lowerPath.endsWith('.webm') || lowerPath.endsWith('.mov');

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-header">
          <div>
            <h2>Incident #{incidentId} Evidence &amp; Audit</h2>
            {incident && (
              <div className="card-sub">
                {incident.camera_id} · {incident.camera_name} ({incident.camera_area})
              </div>
            )}
          </div>
          <div className="actions-cell">
            {incident && (
              <button className="btn" onClick={() => setEditing((v) => !v)}>
                {editing ? 'Cancel Edit' : 'Edit'}
              </button>
            )}
            <button className="btn" onClick={onClose}>Close</button>
          </div>
        </div>

        {loading && <div className="empty-state">Loading incident details…</div>}
        {error && <div className="hash-box hash-status-bad">{error}</div>}

        {incident && !loading && (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <span className={`badge ${incident.status}`}>{incident.status.replaceAll('_', ' ')}</span>
              <span className="chip">{incident.incident_type}</span>
              <span className="chip">AI conf: {Math.round(Number(incident.ai_confidence) * 100)}%</span>
              <span className="chip">Ledger: {incident.ledger_backend}</span>
            </div>

            {editing ? (
              <form onSubmit={handleSaveEdit} className="hash-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="form-field">
                  <span>Camera</span>
                  <select
                    className="input"
                    value={editForm.camera_id}
                    onChange={(e) => setEditForm((f) => ({ ...f, camera_id: e.target.value }))}
                  >
                    {cameras.map((c) => (
                      <option key={c.camera_id} value={c.camera_id}>{c.camera_id} — {c.area}</option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>Incident Type</span>
                  <select
                    className="input"
                    value={editForm.incident_type}
                    onChange={(e) => setEditForm((f) => ({ ...f, incident_type: e.target.value }))}
                  >
                    {TYPES.map((t) => (
                      <option key={t} value={t}>{t.replaceAll('_', ' ')}</option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>Description</span>
                  <input
                    className="input"
                    value={editForm.description}
                    onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                  />
                </label>
                <div className="actions-cell">
                  <button className="btn primary" type="submit" disabled={saving}>
                    {saving ? 'Saving…' : 'Save Metadata'}
                  </button>
                </div>
              </form>
            ) : (
              incident.description && (
                <p style={{ fontSize: '0.86rem', color: 'var(--text)', marginTop: 4 }}>{incident.description}</p>
              )
            )}

            {isVideo ? (
              <video
                src={api.videoUrl(incident.incident_id)}
                controls
                style={{ width: '100%', borderRadius: 10, border: '1px solid var(--border-strong)', marginTop: 8 }}
              />
            ) : (
              <div className="hash-box">
                Evidence file: <strong>{incident.video_path}</strong>
                <div className="card-sub" style={{ marginTop: 4 }}>
                  Non-video placeholder/demo clip. Upload an MP4/WebM clip in <strong>Simulator &amp; Detector</strong> or run <code>backend/detectors/detect.py</code> for video playback.
                </div>
              </div>
            )}

            <div className="hash-box">
              <div><strong>Stored DB SHA-256:</strong> {incident.video_hash}</div>
              <div style={{ marginTop: 4 }}><strong>Ledger Tx ID:</strong> {incident.ledger_tx_id || '—'}</div>
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="btn primary" disabled={checking} onClick={handleVerifyHash}>
                {checking ? 'Checking…' : 'Verify SHA-256 Integrity'}
              </button>
              <a
                className="btn"
                href={api.reportUrl(incident.incident_id)}
                download={`incident_${incident.incident_id}_evidence_report.json`}
                style={{ textDecoration: 'none' }}
              >
                Download Forensic Report (JSON)
              </a>
              <button className="btn" type="button" onClick={() => window.print()}>
                Print Summary
              </button>
              <button className="btn reject" type="button" disabled={saving} onClick={handleDelete}>
                Delete Incident
              </button>
            </div>

            {integrity && (
              <div className={`hash-box ${integrity.verified ? 'hash-status-ok' : 'hash-status-bad'}`}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>
                  {integrity.verified
                    ? '✓ INTEGRITY VERIFIED — Disk, DB, and Ledger hashes match'
                    : '✗ TAMPER ALERT / MISMATCH DETECTED'}
                </div>
                <div>Disk hash: {integrity.disk_hash || 'MISSING'}</div>
                <div>DB hash: {integrity.db_hash}</div>
                <div>Ledger hash ({integrity.ledger_backend}): {integrity.ledger_hash || 'NOT FOUND'}</div>
                <div>Ledger status: {integrity.ledger_status || '—'} (authority: {integrity.ledger_authority || '—'})</div>
              </div>
            )}

            <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: 8 }}>
                Human Verification Action (as {reviewer || 'Operator_1'})
              </div>
              <input
                className="input"
                style={{ width: '100%', marginBottom: 10 }}
                placeholder="Optional review notes…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <div className="actions-cell">
                <button className="btn verify" disabled={saving} onClick={() => handleUpdate('VERIFIED')}>
                  Mark VERIFIED
                </button>
                <button className="btn investigate" disabled={saving} onClick={() => handleUpdate('UNDER_INVESTIGATION')}>
                  Under Investigation
                </button>
                <button className="btn reject" disabled={saving} onClick={() => handleUpdate('FALSE_ALARM')}>
                  Mark FALSE ALARM
                </button>
              </div>
            </div>

            <div style={{ marginTop: 18, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: 8 }}>Chain-of-Custody History</div>
              <table>
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>Updated By</th>
                    <th>Notes</th>
                    <th>Timestamp</th>
                    <th>Ledger Tx</th>
                  </tr>
                </thead>
                <tbody>
                  {(incident.history || []).map((h) => (
                    <tr key={h.history_id}>
                      <td><span className={`badge ${h.status}`}>{h.status}</span></td>
                      <td>{h.updated_by}</td>
                      <td className="card-sub">{h.notes || '—'}</td>
                      <td className="card-sub">{formatDateTime(h.updated_at, timeZone)}</td>
                      <td className="mono">{h.ledger_tx_id || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
