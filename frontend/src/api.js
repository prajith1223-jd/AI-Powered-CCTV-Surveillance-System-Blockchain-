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

export const api = {
  baseUrl: API_BASE,
  health: () => request('/health'),
  cameras: () => request('/cameras'),
  incidents: (status) => {
    const qs = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
    return request(`/incidents${qs}`);
  },
  incident: (id) => request(`/incidents/${id}`),
  updateStatus: (id, new_status, reviewer, notes = '') =>
    request(`/incidents/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ new_status, reviewer, notes }),
    }),
  verifyIntegrity: (id) => request(`/incidents/${id}/verify`),
  videoUrl: (id) => `${API_BASE}/incidents/${id}/video`,
  hotspots: () => request('/analytics/hotspots'),
  summary: () => request('/analytics/summary'),
  ledger: () => request('/ledger'),
  seedDemo: () => request('/demo/seed', { method: 'POST' }),
};
