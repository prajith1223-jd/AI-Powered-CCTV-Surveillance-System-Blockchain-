const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      detail = data.detail || detail;
    } catch {
      // ignore non-json errors
    }
    throw new Error(detail);
  }
  return res.json();
}

function buildIncidentQuery({ status, camera_id, incident_type, search, sort_by } = {}) {
  const params = new URLSearchParams();
  if (status && status !== 'ALL') params.set('status', status);
  if (camera_id && camera_id !== 'ALL') params.set('camera_id', camera_id);
  if (incident_type && incident_type !== 'ALL') params.set('incident_type', incident_type);
  if (search && search.trim()) params.set('search', search.trim());
  if (sort_by && sort_by !== 'newest') params.set('sort_by', sort_by);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  baseUrl: API_BASE,
  eventsUrl: `${API_BASE}/events/stream`,
  health: () => request('/health'),
  cameras: () => request('/cameras'),
  createCamera: (payload) =>
    request('/cameras', { method: 'POST', body: JSON.stringify(payload) }),
  updateCamera: (cameraId, payload) =>
    request(`/cameras/${encodeURIComponent(cameraId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateCameraStatus: (cameraId, status) =>
    request(`/cameras/${encodeURIComponent(cameraId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  deleteCamera: (cameraId) =>
    request(`/cameras/${encodeURIComponent(cameraId)}`, { method: 'DELETE' }),
  alerts: (status) => {
    const qs = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
    return request(`/alerts${qs}`);
  },
  acknowledgeAlert: (alertId, reviewer) =>
    request(`/alerts/${alertId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ reviewer }),
    }),
  incidents: (filters = {}) => {
    const normalized = typeof filters === 'string' ? { status: filters } : filters;
    return request(`/incidents${buildIncidentQuery(normalized)}`);
  },
  exportCsvUrl: (filters = {}) => `${API_BASE}/incidents/export${buildIncidentQuery(filters)}`,
  incident: (id) => request(`/incidents/${id}`),
  editIncident: (id, payload) =>
    request(`/incidents/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteIncident: (id) => request(`/incidents/${id}`, { method: 'DELETE' }),
  updateStatus: (id, new_status, reviewer, notes = '') =>
    request(`/incidents/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ new_status, reviewer, notes }),
    }),
  bulkUpdateStatus: (incident_ids, new_status, reviewer, notes = '') =>
    request('/incidents/bulk-status', {
      method: 'POST',
      body: JSON.stringify({ incident_ids, new_status, reviewer, notes }),
    }),
  simulateIncident: (payload) =>
    request('/incidents/simulate', { method: 'POST', body: JSON.stringify(payload) }),
  uploadClip: async (file, { camera_id, incident_type, confidence, description }) => {
    const params = new URLSearchParams({
      camera_id,
      incident_type,
      confidence: String(confidence),
      filename: file.name,
      description: description || 'Uploaded evidence clip',
    });
    const res = await fetch(`${API_BASE}/incidents/upload?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const data = await res.json();
        detail = data.detail || detail;
      } catch {
        // ignore non-json errors
      }
      throw new Error(detail);
    }
    return res.json();
  },
  verifyIntegrity: (id) => request(`/incidents/${id}/verify`),
  reportUrl: (id) => `${API_BASE}/incidents/${id}/report`,
  videoUrl: (id) => `${API_BASE}/incidents/${id}/video`,
  hotspots: () => request('/analytics/hotspots'),
  summary: () => request('/analytics/summary'),
  performance: () => request('/analytics/performance'),
  ledger: () => request('/ledger'),
  auditLedger: () => request('/ledger/audit'),
  publicSources: () => request('/public-sources'),
  sampleVideoUrl: (pathOrUrl) =>
    pathOrUrl?.startsWith('http') ? pathOrUrl : `${API_BASE}${pathOrUrl || ''}`,
  queuePublicSource: (sourceId) =>
    request(`/public-sources/${encodeURIComponent(sourceId)}/create-incident`, { method: 'POST' }),
  seedDemo: () => request('/demo/seed', { method: 'POST' }),
  resetDemo: (reseed = true) =>
    request('/admin/reset-demo', { method: 'POST', body: JSON.stringify({ reseed }) }),
};
