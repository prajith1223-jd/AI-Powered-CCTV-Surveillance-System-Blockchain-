import React, { useMemo, useState } from 'react';
import HotspotMap from '../components/HotspotMap.jsx';

export default function MapPage({ hotspots, cameras }) {
  const [baseStyle, setBaseStyle] = useState('satellite');
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showCameras, setShowCameras] = useState(true);
  const [showRings, setShowRings] = useState(true);
  const [showCoverage, setShowCoverage] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [cameraStatusFilter, setCameraStatusFilter] = useState('ALL');
  const [heatRadius, setHeatRadius] = useState(34);
  const [heatBlur, setHeatBlur] = useState(22);
  const [zoneSearch, setZoneSearch] = useState('');
  const [focusCoords, setFocusCoords] = useState(null);

  const filteredHotspots = useMemo(() => {
    const q = zoneSearch.trim().toLowerCase();
    if (!q) return hotspots;
    return hotspots.filter(
      (h) =>
        String(h.area_name || '').toLowerCase().includes(q) ||
        String(h.camera_id || '').toLowerCase().includes(q) ||
        String(h.camera_name || '').toLowerCase().includes(q)
    );
  }, [hotspots, zoneSearch]);

  const matchingCameras = useMemo(() => {
    const q = zoneSearch.trim().toLowerCase();
    const base =
      cameraStatusFilter === 'ALL'
        ? cameras
        : cameras.filter((c) => (c.status || 'ONLINE') === cameraStatusFilter);
    if (!q) return base;
    return base.filter(
      (c) =>
        String(c.area || '').toLowerCase().includes(q) ||
        String(c.camera_id || '').toLowerCase().includes(q) ||
        String(c.name || '').toLowerCase().includes(q)
    );
  }, [cameras, cameraStatusFilter, zoneSearch]);

  return (
    <div>
      <p className="page-lead">
        Interactive Chennai GIS command map with Satellite, Hybrid, Street, Dark GIS, and Light Minimal layers, heat-density tuning, camera coverage rings, and fullscreen mode.
      </p>

      <div className="map-page-grid">
        <div className="card" style={{ padding: 12 }}>
          <HotspotMap
            hotspots={hotspots}
            cameras={cameras}
            height={630}
            baseStyle={baseStyle}
            onBaseStyleChange={setBaseStyle}
            showHeatmap={showHeatmap}
            showCameras={showCameras}
            showRings={showRings}
            showCoverage={showCoverage}
            showLabels={showLabels}
            cameraStatusFilter={cameraStatusFilter}
            heatRadius={heatRadius}
            heatBlur={heatBlur}
            focusCoords={focusCoords}
            showToolbar
            frameless
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <div className="card-header">
              <h2>Overlay Controls</h2>
            </div>

            <label className="toggle-row" style={{ cursor: 'pointer' }}>
              <span>Heat Density Layer</span>
              <input type="checkbox" checked={showHeatmap} onChange={(e) => setShowHeatmap(e.target.checked)} />
            </label>
            <label className="toggle-row" style={{ cursor: 'pointer' }}>
              <span>Verified Zone Rings</span>
              <input type="checkbox" checked={showRings} onChange={(e) => setShowRings(e.target.checked)} />
            </label>
            <label className="toggle-row" style={{ cursor: 'pointer' }}>
              <span>CCTV Camera Markers</span>
              <input type="checkbox" checked={showCameras} onChange={(e) => setShowCameras(e.target.checked)} />
            </label>
            <label className="toggle-row" style={{ cursor: 'pointer' }}>
              <span>Coverage Radius (650m)</span>
              <input type="checkbox" checked={showCoverage} onChange={(e) => setShowCoverage(e.target.checked)} />
            </label>
            <label className="toggle-row" style={{ cursor: 'pointer' }}>
              <span>Permanent Camera Labels</span>
              <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />
            </label>

            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label className="form-field">
                <span>Camera Status Filter</span>
                <select
                  className="input"
                  value={cameraStatusFilter}
                  onChange={(e) => setCameraStatusFilter(e.target.value)}
                >
                  <option value="ALL">All Cameras ({cameras.length})</option>
                  <option value="ONLINE">Online Only</option>
                  <option value="MAINTENANCE">Maintenance Only</option>
                  <option value="OFFLINE">Offline Only</option>
                </select>
              </label>

              <label className="form-field">
                <span>Heat Radius: <strong className="mono">{heatRadius}px</strong></span>
                <input
                  type="range"
                  min="15"
                  max="60"
                  step="1"
                  value={heatRadius}
                  onChange={(e) => setHeatRadius(Number(e.target.value))}
                />
              </label>

              <label className="form-field">
                <span>Heat Blur: <strong className="mono">{heatBlur}px</strong></span>
                <input
                  type="range"
                  min="10"
                  max="40"
                  step="1"
                  value={heatBlur}
                  onChange={(e) => setHeatBlur(Number(e.target.value))}
                />
              </label>
            </div>
          </div>

          <div className="card" style={{ flex: 1, maxHeight: 410, overflowY: 'auto' }}>
            <div className="card-header">
              <div>
                <h2>Chennai Zones &amp; Cameras</h2>
                <div className="card-sub">Search or click to fly to location</div>
              </div>
              <span className="chip">{filteredHotspots.length}</span>
            </div>

            <input
              className="input"
              style={{ width: '100%', marginBottom: 10 }}
              placeholder="Search area or camera (e.g. T. Nagar)…"
              value={zoneSearch}
              onChange={(e) => setZoneSearch(e.target.value)}
            />

            {focusCoords && (
              <button
                className="btn"
                style={{ width: '100%', marginBottom: 10 }}
                onClick={() => setFocusCoords(null)}
              >
                Reset View to All Cameras
              </button>
            )}

            <div className="sidebar-group-label" style={{ padding: 0, marginTop: 2 }}>
              Ranked Hotspots ({filteredHotspots.length})
            </div>
            {filteredHotspots.length === 0 ? (
              <div className="card-sub" style={{ marginBottom: 10 }}>No matching hotspot zones.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {filteredHotspots.map((h, idx) => (
                  <button
                    key={h.camera_id}
                    className="zone-card"
                    onClick={() => setFocusCoords({ lat: Number(h.lat), lng: Number(h.lng), zoom: 15, ts: Date.now() })}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong>#{idx + 1} {h.area_name}</strong>
                      <span className="badge VERIFIED">{h.count}</span>
                    </div>
                    <div className="card-sub" style={{ marginTop: 2 }}>
                      {h.camera_id} · {h.camera_name}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {zoneSearch.trim() && (
              <>
                <div className="sidebar-group-label" style={{ padding: 0 }}>
                  Matching Cameras ({matchingCameras.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {matchingCameras.map((c) => (
                    <button
                      key={c.camera_id}
                      className="zone-card"
                      onClick={() => setFocusCoords({ lat: Number(c.lat), lng: Number(c.lng), zoom: 16, ts: Date.now() })}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong className="mono">{c.camera_id}</strong>
                        <span className="card-sub">{c.status}</span>
                      </div>
                      <div className="card-sub">{c.area} · {c.name}</div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
