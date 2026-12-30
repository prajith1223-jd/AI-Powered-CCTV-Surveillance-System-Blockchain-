import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { formatDateTime } from '../preferences.js';
import BrandLogo from './BrandLogo.jsx';

const TYPES = ['fight', 'snatching', 'fall', 'crowd_disturbance', 'intrusion'];

function parseCueSeconds(incident) {
  if (!incident) return 4;
  const match = String(incident.description || '').match(/\[at\s+(\d{1,2}):(\d{2})\]/i);
  if (match) {
    return Math.max(0, Number(match[1]) * 60 + Number(match[2]));
  }
  return 3 + (Number(incident.incident_id || 1) % 6);
}

function formatCue(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export default function IncidentDetailModal({
  incidentId,
  cameras = [],
  reviewer,
  timeZone,
  autoPlayReview = false,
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
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [videoDuration, setVideoDuration] = useState(0);
  const videoRef = useRef(null);
  const videoSectionRef = useRef(null);
  const jumpedRef = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setIntegrity(null);
    setEditing(false);
    jumpedRef.current = false;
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

  const rawCueSec = useMemo(() => parseCueSeconds(incident), [incident]);
  const cueSec = videoDuration > 0 ? Math.min(rawCueSec, Math.max(0, videoDuration - 1)) : rawCueSec;

  const jumpToIncident = (autoPlay = true) => {
    const vid = videoRef.current;
    if (!vid) return;
    try {
      vid.currentTime = cueSec;
      if (autoPlay) {
        vid.muted = true;
        vid.play().catch(() => {});
      }
    } catch {
      // ignore seek errors before metadata loads
    }
  };

  useEffect(() => {
    if (!autoPlayReview || loading || !incident) return;
    const t = window.setTimeout(() => {
      videoSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => window.clearTimeout(t);
  }, [autoPlayReview, loading, incident]);

  const handleVideoLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
    setVideoDuration(dur);
    if (autoPlayReview && !jumpedRef.current) {
      jumpedRef.current = true;
      const target = dur > 0 ? Math.min(rawCueSec, Math.max(0, dur - 1)) : rawCueSec;
      try {
        vid.currentTime = target;
        vid.muted = true;
        vid.play().catch(() => {});
      } catch {
        // ignore seek errors
      }
    }
  };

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

  const handleCopyProof = async () => {
    if (!incident) return;
    const text = [
      `SentinelChain Evidence Proof`,
      `Incident ID: #${incident.incident_id}`,
      `Camera: ${incident.camera_id} (${incident.camera_area})`,
      `Type: ${incident.incident_type} | Severity: ${incident.severity || 'MEDIUM'} | AI Conf: ${Math.round(Number(incident.ai_confidence) * 100)}%`,
      `Flagged Moment: ${formatCue(cueSec)}`,
      `Status: ${incident.status}`,
      `SHA-256: ${incident.video_hash}`,
      `Ledger: ${incident.ledger_backend} | Tx: ${incident.ledger_tx_id || '—'}`,
      integrity ? `Integrity Verified: ${integrity.verified ? 'YES' : 'NO'}` : `Integrity Verified: Not checked yet`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy proof to clipboard.');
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BrandLogo size={26} />
            <div>
              <h2>
                {autoPlayReview ? `Verify Incident #${incidentId}` : `Incident #${incidentId} Evidence & Audit`}
              </h2>
              {incident && (
                <div className="card-sub">
                  {incident.camera_id} · {incident.camera_name} ({incident.camera_area})
                </div>
              )}
            </div>
          </div>
          <div className="actions-cell">
            {incident && (
              <button className="btn sm" onClick={() => setEditing((v) => !v)}>
                {editing ? 'Cancel Edit' : 'Edit'}
              </button>
            )}
            <button className="btn sm" onClick={onClose}>Close</button>
          </div>
        </div>

        {loading && <div className="empty-state">Loading incident video &amp; audit trail…</div>}
        {error && <div className="hash-box hash-status-bad">{error}</div>}

        {incident && !loading && (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <span className={`badge ${incident.status}`}>{incident.status.replaceAll('_', ' ')}</span>
              <span className="chip">{incident.incident_type.replaceAll('_', ' ')}</span>
              <span className="chip">{incident.severity || 'MEDIUM'}</span>
              <span className="chip">AI {Math.round(Number(incident.ai_confidence) * 100)}%</span>
              <span className="chip">Ledger: {incident.ledger_backend}</span>
            </div>

            {editing ? (
              <form onSubmit={handleSaveEdit} className="hash-box" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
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
                <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 12px' }}>
                  {incident.description}
                </p>
              )
            )}

            <div ref={videoSectionRef}>
              {isVideo ? (
                <div className="video-review-frame">
                  <video
                    ref={videoRef}
                    src={api.videoUrl(incident.incident_id)}
                    controls
                    muted={autoPlayReview}
                    playsInline
                    onLoadedMetadata={handleVideoLoadedMetadata}
                    style={{ width: '100%', maxHeight: 390, display: 'block', background: '#000' }}
                  />
                  <div className="video-review-bar">
                    <div className="mono" style={{ fontSize: '0.73rem' }}>
                      ● Flagged moment: <strong>{formatCue(cueSec)}</strong> · {incident.camera_id} ({incident.incident_type.replaceAll('_', ' ')})
                    </div>
                    <div className="actions-cell">
                      <button type="button" className="btn sm" onClick={() => jumpToIncident(true)}>
                        Jump to {formatCue(cueSec)}
                      </button>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => {
                          if (!videoRef.current) return;
                          videoRef.current.currentTime = 0;
                          videoRef.current.play().catch(() => {});
                        }}
                      >
                        Replay Start
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="hash-box">
                  Evidence file: <strong>{incident.video_path}</strong>
                  <div className="card-sub" style={{ marginTop: 4 }}>
                    Non-video placeholder clip. Upload an MP4/WebM clip in <strong>Simulator &amp; Detector</strong> or run <code>backend/detectors/detect.py</code>.
                  </div>
                </div>
              )}
            </div>

            <div style={{ marginTop: 14, padding: 14, borderRadius: 9, border: '1px solid var(--border-strong)', background: 'var(--surface-subtle)' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: 8 }}>
                Human Verification Decision (reviewer: {reviewer || 'Operator_1'})
              </div>
              <input
                className="input"
                style={{ width: '100%', marginBottom: 10 }}
                placeholder="Optional review notes (e.g. confirmed altercation at 00:08)…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <div className="actions-cell">
                <button className="btn primary" disabled={saving} onClick={() => handleUpdate('VERIFIED')}>
                  Confirm VERIFIED
                </button>
                <button className="btn" disabled={saving} onClick={() => handleUpdate('UNDER_INVESTIGATION')}>
                  Under Investigation
                </button>
                <button className="btn reject" disabled={saving} onClick={() => handleUpdate('FALSE_ALARM')}>
                  Mark False Alarm
                </button>
              </div>
            </div>

            <div className="hash-box" style={{ marginTop: 14 }}>
              <div><strong>Stored DB SHA-256:</strong> {incident.video_hash}</div>
              <div style={{ marginTop: 4 }}><strong>Ledger Tx ID:</strong> {incident.ledger_tx_id || '—'}</div>
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="btn sm" disabled={checking} onClick={handleVerifyHash}>
                {checking ? 'Checking…' : 'Verify SHA-256 Integrity'}
              </button>
              <a
                className="btn sm"
                href={api.reportUrl(incident.incident_id)}
                download={`incident_${incident.incident_id}_evidence_report.json`}
              >
                Download JSON Report
              </a>
              <button className="btn sm" type="button" onClick={handleCopyProof}>
                {copied ? 'Proof Copied' : 'Copy Proof'}
              </button>
              <button className="btn sm" type="button" onClick={() => window.print()}>
                Print
              </button>
              <button className="btn sm reject" type="button" disabled={saving} onClick={handleDelete}>
                Delete
              </button>
            </div>

            {integrity && (
              <div className={`hash-box ${integrity.verified ? 'hash-status-ok' : 'hash-status-bad'}`}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>
                  {integrity.verified
                    ? 'INTEGRITY VERIFIED — Disk, DB, and Ledger hashes match'
                    : 'TAMPER ALERT / MISMATCH DETECTED'}
                </div>
                <div>Disk hash: {integrity.disk_hash || 'MISSING'}</div>
                <div>DB hash: {integrity.db_hash}</div>
                <div>Ledger hash ({integrity.ledger_backend}): {integrity.ledger_hash || 'NOT FOUND'}</div>
                <div>Ledger status: {integrity.ledger_status || '—'} (authority: {integrity.ledger_authority || '—'})</div>
              </div>
            )}

            <div style={{ marginTop: 18, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: 8 }}>Chain-of-Custody History</div>
              <div className="table-wrap">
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
            </div>
          </>
        )}
      </div>
    </div>
  );
}
