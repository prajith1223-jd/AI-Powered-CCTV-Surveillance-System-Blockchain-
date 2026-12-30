import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

function extractYouTubeEmbedUrl(rawUrl) {
  const value = String(rawUrl || '').trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${encodeURIComponent(v)}`;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'live' || parts[0] === 'embed' || parts[0] === 'shorts') && parts[1]) {
        return `https://www.youtube.com/embed/${encodeURIComponent(parts[1])}`;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export default function LiveFeedsPage({ onQueuedIncident, onToast }) {
  const [sources, setSources] = useState([]);
  const [cityFilter, setCityFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [youtubeInput, setYoutubeInput] = useState('');
  const [embedUrl, setEmbedUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .publicSources()
      .then((data) => {
        if (active) setSources(data);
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
  }, []);

  const cities = useMemo(
    () => ['ALL', ...Array.from(new Set(sources.map((s) => s.city)))],
    [sources]
  );

  const visibleSources = useMemo(
    () => (cityFilter === 'ALL' ? sources : sources.filter((s) => s.city === cityFilter)),
    [sources, cityFilter]
  );

  const handleLoadYouTube = (e) => {
    e.preventDefault();
    const url = extractYouTubeEmbedUrl(youtubeInput);
    if (!url) {
      setError('Paste a valid public YouTube watch, live, or youtu.be link.');
      return;
    }
    setError('');
    setEmbedUrl(url);
  };

  const handleQueueForVerification = async (source) => {
    setBusyId(source.source_id);
    setError('');
    try {
      const created = await api.queuePublicSource(source.source_id);
      onToast(
        `Queued ${source.city} clip as Incident #${created.incident_id} — opening video for verification.`,
        'ok'
      );
      onQueuedIncident(created.incident_id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <p className="page-lead">
        Free public camera hubs across Tamil Nadu paired with real open-source playable MP4 surveillance clips (Intel IoT DevKit) for end-to-end SHA-256 verification.
      </p>

      <div className="hash-box" style={{ marginTop: 0, marginBottom: 16 }}>
        <strong>Source Transparency:</strong> Tamil Nadu does not publish an open, unauthenticated government CCTV RTSP API.
        No private or unauthorized cameras are used. Below you can watch &amp; verify real open-source sample MP4 feeds locally,
        or paste any public YouTube Live URL from Tamil Nadu cities into the live viewer.
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <div>
            <h2>Public Live Stream Viewer (YouTube Live Embed)</h2>
            <div className="card-sub">
              Click <strong>Find Live Stream</strong> on any city card below, then paste the active URL here to watch inside the dashboard.
            </div>
          </div>
          {embedUrl && (
            <button className="btn reject" onClick={() => { setEmbedUrl(''); setYoutubeInput(''); }}>
              Clear Viewer
            </button>
          )}
        </div>

        <form onSubmit={handleLoadYouTube} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: '1 1 320px' }}
            placeholder="https://www.youtube.com/watch?v=... or https://www.youtube.com/live/..."
            value={youtubeInput}
            onChange={(e) => setYoutubeInput(e.target.value)}
          />
          <button className="btn primary" type="submit">Load Live Stream</button>
        </form>

        {embedUrl && (
          <div style={{ marginTop: 12 }}>
            <iframe
              src={embedUrl}
              title="Tamil Nadu Public Live Stream"
              style={{ width: '100%', height: 390, border: '1px solid var(--border-strong)', borderRadius: 10 }}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        )}
      </div>

      {error && <div className="hash-box hash-status-bad" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="filter-pills" style={{ marginBottom: 14 }}>
        {cities.map((c) => (
          <button
            key={c}
            className={`pill-btn ${cityFilter === c ? 'active' : ''}`}
            onClick={() => setCityFilter(c)}
          >
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="empty-state">Loading Tamil Nadu camera sources…</div>
      ) : (
        <div className="two-col-grid">
          {visibleSources.map((src) => (
            <div key={src.source_id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 style={{ fontSize: '0.96rem' }}>{src.city} — {src.area}</h2>
                  <div className="card-sub">{src.title}</div>
                </div>
                <span className="chip">
                  {src.source_kind === 'open_sample_video' ? 'OPEN MP4' : 'LIVE HUB'}
                </span>
              </div>

              {src.sample_available ? (
                <video
                  src={api.sampleVideoUrl(src.sample_video_url)}
                  controls
                  muted
                  preload="metadata"
                  style={{ width: '100%', maxHeight: 230, borderRadius: 8, background: '#000', border: '1px solid var(--border-strong)' }}
                />
              ) : (
                <div className="empty-state">Local sample MP4 missing in data/raw_videos/</div>
              )}

              <div className="card-sub">{src.attribution}</div>
              <div className="card-sub mono">
                {src.camera_id} · {Number(src.lat).toFixed(4)}, {Number(src.lng).toFixed(4)}
              </div>

              <div className="actions-cell" style={{ marginTop: 'auto' }}>
                <button
                  className="btn primary"
                  disabled={!src.sample_available || busyId === src.source_id}
                  onClick={() => handleQueueForVerification(src)}
                >
                  {busyId === src.source_id ? 'Queueing…' : 'Verify This Video'}
                </button>
                <a
                  className="btn"
                  href={src.public_live_search_url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ textDecoration: 'none' }}
                >
                  Find Live Stream ↗
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
