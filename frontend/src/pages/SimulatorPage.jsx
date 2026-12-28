import React, { useState } from 'react';
import { api } from '../api.js';

const TYPES = ['fight', 'snatching', 'fall', 'crowd_disturbance', 'intrusion'];

export default function SimulatorPage({ cameras, onIncidentCreated, onToast }) {
  const [cameraId, setCameraId] = useState(cameras[0]?.camera_id || 'CAM-01');
  const [incidentType, setIncidentType] = useState('fight');
  const [confidence, setConfidence] = useState(0.89);
  const [description, setDescription] = useState('Simulated altercation flagged for operator review');
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState(null);
  const [error, setError] = useState('');

  // Upload real video / evidence clip
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadCam, setUploadCam] = useState(cameras[0]?.camera_id || 'CAM-01');
  const [uploadType, setUploadType] = useState('fight');
  const [uploadConf, setUploadConf] = useState(0.85);
  const [uploadDesc, setUploadDesc] = useState('Uploaded CCTV clip for human verification');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const handleTrigger = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const created = await api.simulateIncident({
        camera_id: cameraId,
        incident_type: incidentType,
        confidence: Number(confidence),
        description,
      });
      setLastResult(created);
      onIncidentCreated(created);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      setUploadError('Select a video or evidence file first (.mp4, .webm, .mov, .avi, .txt).');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const created = await api.uploadClip(uploadFile, {
        camera_id: uploadCam,
        incident_type: uploadType,
        confidence: Number(uploadConf),
        description: uploadDesc,
      });
      setLastResult(created);
      setUploadFile(null);
      onToast(`Uploaded ${created.video_path} as Incident #${created.incident_id}.`, 'ok');
      onIncidentCreated(created);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const yoloCmd = `python -m backend.detectors.detect --source data/raw_videos/staged_test.mp4 --camera-id ${cameraId} --model models/yolov8n.pt`;
  const webcamCmd = `python -m backend.detectors.detect --source 0 --camera-id ${cameraId} --model models/yolov8n.pt`;

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast('Command copied to clipboard.', 'ok');
    } catch {
      onToast('Copy failed — select and copy manually.', 'error');
    }
  };

  return (
    <div>
      <p className="page-lead">
        Trigger simulated alerts, upload real CCTV clips for SHA-256 hashing &amp; playback, or copy YOLOv8 detector commands.
      </p>

      <div className="two-col-grid">
        <div className="card">
          <div className="card-header">
            <div>
              <h2>Interactive Alert Simulator</h2>
              <div className="card-sub">Writes a real SHA-256 hashed stub &amp; broadcasts over SSE</div>
            </div>
          </div>

          <form onSubmit={handleTrigger} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="form-field">
              <span>Camera Source</span>
              <select className="input" value={cameraId} onChange={(e) => setCameraId(e.target.value)}>
                {cameras.map((c) => (
                  <option key={c.camera_id} value={c.camera_id}>
                    {c.camera_id} — {c.area} ({c.name})
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Incident Classification</span>
              <select className="input" value={incidentType} onChange={(e) => setIncidentType(e.target.value)}>
                {TYPES.map((t) => (
                  <option key={t} value={t}>{t.replaceAll('_', ' ')}</option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>AI Confidence: <strong className="mono">{Math.round(confidence * 100)}%</strong></span>
              <input
                type="range"
                min="0.35"
                max="0.99"
                step="0.01"
                value={confidence}
                onChange={(e) => setConfidence(Number(e.target.value))}
              />
            </label>

            <label className="form-field">
              <span>Incident Description</span>
              <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} required />
            </label>

            {error && <div className="hash-box hash-status-bad">{error}</div>}

            <button type="submit" className="btn primary" disabled={submitting || cameras.length === 0}>
              {submitting ? 'Dispatching Simulated Alert…' : 'Trigger Simulated Police Alert'}
            </button>
          </form>

          {lastResult && (
            <div className="hash-box hash-status-ok" style={{ marginTop: 14 }}>
              <strong>✓ Created Incident #{lastResult.incident_id}</strong> ({lastResult.camera_id} · {lastResult.incident_type})
              <div style={{ marginTop: 4 }}>SHA-256: {lastResult.video_hash}</div>
              <div>Ledger Tx: {lastResult.ledger_tx_id || '—'}</div>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2>Upload Real Video Evidence</h2>
              <div className="card-sub">Supports .mp4, .webm, .mov, .avi, .txt (up to 50 MB)</div>
            </div>
          </div>

          <form onSubmit={handleUpload} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="form-field">
              <span>Evidence File</span>
              <input
                className="input"
                type="file"
                accept=".mp4,.webm,.mov,.avi,.txt"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
              />
            </label>

            <div className="two-col-grid" style={{ gap: 10 }}>
              <label className="form-field">
                <span>Camera</span>
                <select className="input" value={uploadCam} onChange={(e) => setUploadCam(e.target.value)}>
                  {cameras.map((c) => (
                    <option key={c.camera_id} value={c.camera_id}>{c.camera_id} — {c.area}</option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Type</span>
                <select className="input" value={uploadType} onChange={(e) => setUploadType(e.target.value)}>
                  {TYPES.map((t) => (
                    <option key={t} value={t}>{t.replaceAll('_', ' ')}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="form-field">
              <span>Confidence: <strong className="mono">{Math.round(uploadConf * 100)}%</strong></span>
              <input
                type="range"
                min="0.35"
                max="0.99"
                step="0.01"
                value={uploadConf}
                onChange={(e) => setUploadConf(Number(e.target.value))}
              />
            </label>

            <label className="form-field">
              <span>Description</span>
              <input className="input" value={uploadDesc} onChange={(e) => setUploadDesc(e.target.value)} />
            </label>

            {uploadError && <div className="hash-box hash-status-bad">{uploadError}</div>}

            <button type="submit" className="btn primary" disabled={uploading || !uploadFile}>
              {uploading ? 'Uploading & Hashing…' : 'Upload, Hash & Record on Ledger'}
            </button>
          </form>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-header">
          <div>
            <h2>Live OpenCV + YOLOv8 Detector CLI</h2>
            <div className="card-sub">Run from PowerShell against this backend ({api.baseUrl})</div>
          </div>
        </div>

        <div className="two-col-grid">
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: '0.82rem' }}>
              <strong>1. Scan a video file ({cameraId})</strong>
              <button className="btn" style={{ padding: '2px 8px', minHeight: 26 }} onClick={() => copyText(yoloCmd)}>Copy</button>
            </div>
            <div className="code-block">{yoloCmd}</div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: '0.82rem' }}>
              <strong>2. Scan live webcam ({cameraId})</strong>
              <button className="btn" style={{ padding: '2px 8px', minHeight: 26 }} onClick={() => copyText(webcamCmd)}>Copy</button>
            </div>
            <div className="code-block">{webcamCmd}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
