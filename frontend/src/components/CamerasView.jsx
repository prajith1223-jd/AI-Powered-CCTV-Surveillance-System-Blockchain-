import React, { useState } from 'react';
import { api } from '../api.js';

const CAMERA_STATUSES = ['ONLINE', 'MAINTENANCE', 'OFFLINE'];

export default function CamerasView({ cameras, onChanged }) {
  const [form, setForm] = useState({
    camera_id: '',
    name: '',
    area: '',
    lat: '13.0604',
    lng: '80.2496',
    rtsp_url: '',
  });
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleStatusChange = async (cameraId, nextStatus) => {
    setBusyId(cameraId);
    setError('');
    try {
      await api.updateCameraStatus(cameraId, nextStatus);
      onChanged(`Camera ${cameraId} set to ${nextStatus}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleAddCamera = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const created = await api.createCamera({
        camera_id: form.camera_id.trim(),
        name: form.name.trim(),
        area: form.area.trim(),
        lat: Number(form.lat),
        lng: Number(form.lng),
        rtsp_url: form.rtsp_url.trim(),
        status: 'ONLINE',
      });
      setForm({ camera_id: '', name: '', area: '', lat: '13.0604', lng: '80.2496', rtsp_url: '' });
      onChanged(`Camera ${created.camera_id} added and plotted on the hotspot map.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (cam) => {
    setEditingId(cam.camera_id);
    setEditForm({
      name: cam.name,
      area: cam.area,
      lat: String(cam.lat),
      lng: String(cam.lng),
      rtsp_url: cam.rtsp_url || '',
      status: cam.status || 'ONLINE',
    });
    setError('');
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editingId || !editForm) return;
    setBusyId(editingId);
    setError('');
    try {
      await api.updateCamera(editingId, {
        name: editForm.name.trim(),
        area: editForm.area.trim(),
        lat: Number(editForm.lat),
        lng: Number(editForm.lng),
        rtsp_url: editForm.rtsp_url.trim(),
        status: editForm.status,
      });
      setEditingId(null);
      setEditForm(null);
      onChanged(`Camera ${editingId} updated.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (cam) => {
    const ok = window.confirm(`Delete camera ${cam.camera_id} (${cam.area})?`);
    if (!ok) return;
    setBusyId(cam.camera_id);
    setError('');
    try {
      await api.deleteCamera(cam.camera_id);
      onChanged(`Camera ${cam.camera_id} deleted.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h2>Registered CCTV Cameras ({cameras.length})</h2>
            <div className="card-sub">Full CRUD — edit locations, toggle availability, or delete unused cameras</div>
          </div>
        </div>

        {error && <div className="hash-box hash-status-bad" style={{ marginBottom: 12 }}>{error}</div>}

        {editingId && editForm && (
          <form onSubmit={saveEdit} className="hash-box" style={{ marginBottom: 14 }}>
            <div style={{ fontWeight: 600, marginBottom: 10 }}>Editing {editingId}</div>
            <div className="camera-form-grid">
              <input
                className="input"
                placeholder="Name"
                value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
              <input
                className="input"
                placeholder="Area"
                value={editForm.area}
                onChange={(e) => setEditForm((f) => ({ ...f, area: e.target.value }))}
                required
              />
              <input
                className="input"
                type="number"
                step="any"
                value={editForm.lat}
                onChange={(e) => setEditForm((f) => ({ ...f, lat: e.target.value }))}
                required
              />
              <input
                className="input"
                type="number"
                step="any"
                value={editForm.lng}
                onChange={(e) => setEditForm((f) => ({ ...f, lng: e.target.value }))}
                required
              />
              <input
                className="input"
                placeholder="RTSP URL"
                value={editForm.rtsp_url}
                onChange={(e) => setEditForm((f) => ({ ...f, rtsp_url: e.target.value }))}
              />
              <select
                className="input"
                value={editForm.status}
                onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
              >
                {CAMERA_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="actions-cell" style={{ marginTop: 10 }}>
              <button className="btn primary" type="submit" disabled={busyId === editingId}>Save Changes</button>
              <button className="btn" type="button" onClick={() => { setEditingId(null); setEditForm(null); }}>Cancel</button>
            </div>
          </form>
        )}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Camera ID</th>
                <th>Name / Location</th>
                <th>Area</th>
                <th>Coordinates</th>
                <th>Incidents</th>
                <th>Verified</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {cameras.map((cam) => (
                <tr key={cam.camera_id}>
                  <td className="mono" style={{ fontWeight: 700 }}>{cam.camera_id}</td>
                  <td>{cam.name}</td>
                  <td>{cam.area}</td>
                  <td className="mono">{Number(cam.lat).toFixed(4)}, {Number(cam.lng).toFixed(4)}</td>
                  <td className="mono">{cam.incident_count ?? 0}</td>
                  <td className="mono">{cam.verified_count ?? 0}</td>
                  <td>
                    <select
                      className="input"
                      disabled={busyId === cam.camera_id}
                      value={cam.status || 'ONLINE'}
                      onChange={(e) => handleStatusChange(cam.camera_id, e.target.value)}
                    >
                      {CAMERA_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <div className="actions-cell">
                      <button className="btn" onClick={() => startEdit(cam)}>Edit</button>
                      <button
                        className="btn reject"
                        disabled={busyId === cam.camera_id}
                        onClick={() => handleDelete(cam)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2>Register New Camera</h2>
            <div className="card-sub">New cameras immediately appear on the Leaflet map &amp; alert simulator</div>
          </div>
        </div>
        <form onSubmit={handleAddCamera} className="camera-form-grid">
          <input
            className="input"
            placeholder="Camera ID (e.g. CAM-19)"
            value={form.camera_id}
            onChange={(e) => setForm((f) => ({ ...f, camera_id: e.target.value }))}
            required
          />
          <input
            className="input"
            placeholder="Camera Name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            required
          />
          <input
            className="input"
            placeholder="Area / District"
            value={form.area}
            onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))}
            required
          />
          <input
            className="input"
            type="number"
            step="any"
            placeholder="Latitude"
            value={form.lat}
            onChange={(e) => setForm((f) => ({ ...f, lat: e.target.value }))}
            required
          />
          <input
            className="input"
            type="number"
            step="any"
            placeholder="Longitude"
            value={form.lng}
            onChange={(e) => setForm((f) => ({ ...f, lng: e.target.value }))}
            required
          />
          <input
            className="input"
            placeholder="RTSP URL (optional)"
            value={form.rtsp_url}
            onChange={(e) => setForm((f) => ({ ...f, rtsp_url: e.target.value }))}
          />
          <button className="btn primary" type="submit" disabled={saving}>
            {saving ? 'Adding…' : 'Add Camera'}
          </button>
        </form>
      </div>
    </div>
  );
}
