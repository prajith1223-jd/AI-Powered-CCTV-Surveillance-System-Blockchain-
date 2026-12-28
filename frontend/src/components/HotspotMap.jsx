import React, { useEffect, useRef, useState } from 'react';
import L from '../leafletSetup.js';
import 'leaflet.heat';

const DEFAULT_CENTER = [13.0475, 80.2376]; // Chennai, Tamil Nadu
const OPTIONAL_CARTO_KEY = (import.meta.env.VITE_CARTO_API_KEY || '').trim();

export const BASE_LAYERS = [
  { id: 'street', label: 'Street' },
  { id: 'satellite', label: 'Satellite' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'dark', label: 'Dark GIS' },
  { id: 'light', label: 'Light Minimal' },
];

function createTileLayers(styleId) {
  const cartoKeyQuery = OPTIONAL_CARTO_KEY ? `?apikey=${encodeURIComponent(OPTIONAL_CARTO_KEY)}` : '';

  switch (styleId) {
    case 'satellite':
      return [
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          {
            attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
            maxZoom: 19,
          }
        ),
      ];
    case 'hybrid':
      return [
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          {
            attribution: 'Tiles &copy; Esri &mdash; Imagery, Transportation &amp; Places',
            maxZoom: 19,
            zIndex: 1,
          }
        ),
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 19,
            zIndex: 10,
            opacity: 0.92,
          }
        ),
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 19,
            zIndex: 20,
          }
        ),
      ];
    case 'dark':
      // If user provides a CARTO API key in frontend/.env, use native CARTO dark tiles.
      // Otherwise use OpenStreetMap tiles styled dark via CSS so EVERY street name renders with zero API key.
      if (OPTIONAL_CARTO_KEY) {
        return [
          L.tileLayer(`https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png${cartoKeyQuery}`, {
            attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
            subdomains: 'abcd',
            maxZoom: 19,
          }),
        ];
      }
      return [
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
          className: 'tiles-dark-osm',
        }),
      ];
    case 'light':
      if (OPTIONAL_CARTO_KEY) {
        return [
          L.tileLayer(`https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png${cartoKeyQuery}`, {
            attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
            subdomains: 'abcd',
            maxZoom: 19,
          }),
        ];
      }
      return [
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
          className: 'tiles-light-osm',
        }),
      ];
    case 'street':
    default:
      return [
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        }),
      ];
  }
}

export default function HotspotMap({
  hotspots,
  cameras,
  height = 440,
  baseStyle = 'street',
  onBaseStyleChange,
  showHeatmap = true,
  showCameras = true,
  showRings = true,
  showCoverage = false,
  showLabels = false,
  cameraStatusFilter = 'ALL',
  heatRadius = 34,
  heatBlur = 22,
  focusCoords = null,
  showToolbar = false,
  title = 'Verified Crime-Hotspot Map',
  subtitle = 'Leaflet heatmap built strictly from VERIFIED & UNDER_INVESTIGATION incidents',
  frameless = false,
}) {
  const wrapperRef = useRef(null);
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const baseGroupRef = useRef(null);
  const overlayGroupRef = useRef(null);
  const [cursorCoords, setCursorCoords] = useState(null);
  const [zoomLevel, setZoomLevel] = useState(12);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 12,
      scrollWheelZoom: true,
      zoomControl: !showToolbar,
    });

    L.control.scale({ metric: true, imperial: false, position: 'bottomright' }).addTo(map);

    baseGroupRef.current = L.layerGroup().addTo(map);
    overlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const onMove = (e) => setCursorCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
    const onZoom = () => setZoomLevel(map.getZoom());
    map.on('mousemove', onMove);
    map.on('zoomend', onZoom);

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(resizeTimer);
      map.off('mousemove', onMove);
      map.off('zoomend', onZoom);
      map.remove();
      mapRef.current = null;
      baseGroupRef.current = null;
      overlayGroupRef.current = null;
    };
  }, [showToolbar]);

  // Listen to fullscreen state changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
      window.setTimeout(() => mapRef.current?.invalidateSize(), 120);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Re-measure map when container height changes
  useEffect(() => {
    if (!mapRef.current) return;
    const t = window.setTimeout(() => mapRef.current?.invalidateSize(), 90);
    return () => window.clearTimeout(t);
  }, [height, isFullscreen]);

  // Switch basemap layers (all 5 show accurate street & area names with zero API key needed)
  useEffect(() => {
    const baseGroup = baseGroupRef.current;
    if (!baseGroup) return;
    baseGroup.clearLayers();
    createTileLayers(baseStyle).forEach((layer) => layer.addTo(baseGroup));
  }, [baseStyle]);

  // Draw heatmap, zone rings, coverage circles, and camera markers
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const filteredCameras =
      cameraStatusFilter === 'ALL'
        ? cameras
        : cameras.filter((c) => (c.status || 'ONLINE') === cameraStatusFilter);

    // Optional CCTV coverage range circles (650 m radius)
    if (showCoverage) {
      filteredCameras.forEach((cam) => {
        L.circle([cam.lat, cam.lng], {
          radius: 650,
          color: (cam.status || 'ONLINE') === 'ONLINE' ? '#38bdf8' : '#94a3b8',
          weight: 1,
          dashArray: '4 4',
          fillColor: (cam.status || 'ONLINE') === 'ONLINE' ? '#38bdf8' : '#64748b',
          fillOpacity: 0.08,
        }).addTo(group);
      });
    }

    // Heatmap density layer
    if (hotspots.length > 0 && showHeatmap && typeof L.heatLayer === 'function') {
      const maxCount = Math.max(...hotspots.map((h) => Number(h.count) || 1), 1);
      const heatPoints = hotspots.map((h) => [
        Number(h.lat),
        Number(h.lng),
        Math.max(0.35, Number(h.count) / maxCount),
      ]);
      L.heatLayer(heatPoints, {
        radius: Number(heatRadius) || 34,
        blur: Number(heatBlur) || 22,
        maxZoom: 16,
        gradient: { 0.25: '#0ea5e9', 0.5: '#facc15', 0.8: '#f97316', 1.0: '#ef4444' },
      }).addTo(group);
    }

    // Verified zone rings
    if (hotspots.length > 0 && showRings) {
      hotspots.forEach((h) => {
        L.circleMarker([h.lat, h.lng], {
          radius: 10 + Math.min(Number(h.count) * 2.5, 16),
          color: '#f97316',
          weight: 2,
          fillColor: '#ef4444',
          fillOpacity: 0.22,
        })
          .bindPopup(
            `<strong>${h.area_name} (${h.camera_id})</strong><br/>` +
              `Verified / Investigating: <b>${h.count}</b><br/>` +
              `${h.camera_name}<br/>` +
              `<span style="color:#64748b">${Number(h.lat).toFixed(4)}, ${Number(h.lng).toFixed(4)}</span>`
          )
          .addTo(group);
      });
    }

    // Camera markers (+ optional permanent ID labels)
    if (showCameras) {
      filteredCameras.forEach((cam) => {
        const status = cam.status || 'ONLINE';
        const color = status === 'ONLINE' ? '#38bdf8' : status === 'MAINTENANCE' ? '#f59e0b' : '#f43f5e';
        const marker = L.circleMarker([cam.lat, cam.lng], {
          radius: 5.5,
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.88,
        }).bindPopup(
          `<strong>${cam.camera_id}</strong> · ${status}<br/>` +
            `${cam.name}<br/>` +
            `Area: <b>${cam.area}</b><br/>` +
            `Incidents: ${cam.incident_count ?? 0} (${cam.verified_count ?? 0} verified)<br/>` +
            `<span style="color:#64748b">${Number(cam.lat).toFixed(4)}, ${Number(cam.lng).toFixed(4)}</span>`
        );

        if (showLabels) {
          marker.bindTooltip(cam.camera_id, {
            permanent: true,
            direction: 'top',
            offset: [0, -7],
            className: 'map-cam-label',
          });
        }
        marker.addTo(group);
      });
    }

    // Fit initial view cleanly to Chennai cameras/hotspots
    if (!focusCoords) {
      const targetPoints =
        filteredCameras.length > 0
          ? filteredCameras.map((c) => [Number(c.lat), Number(c.lng)])
          : hotspots.map((h) => [Number(h.lat), Number(h.lng)]);
      if (targetPoints.length > 0) {
        const bounds = L.latLngBounds(targetPoints);
        if (bounds.isValid()) {
          map.fitBounds(bounds.pad(0.18), { maxZoom: 13 });
        }
      }
    }
  }, [
    hotspots,
    cameras,
    showHeatmap,
    showCameras,
    showRings,
    showCoverage,
    showLabels,
    cameraStatusFilter,
    heatRadius,
    heatBlur,
    focusCoords,
  ]);

  // Smooth fly-to when user selects a zone or camera
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCoords) return;
    map.flyTo([focusCoords.lat, focusCoords.lng], focusCoords.zoom || 15, { duration: 0.65 });
  }, [focusCoords]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts = cameras.map((c) => [Number(c.lat), Number(c.lng)]);
    if (pts.length > 0) {
      const bounds = L.latLngBounds(pts);
      if (bounds.isValid()) map.fitBounds(bounds.pad(0.18), { maxZoom: 13 });
    } else {
      map.flyTo(DEFAULT_CENTER, 12, { duration: 0.5 });
    }
  };

  const handleResetChennai = () => {
    mapRef.current?.flyTo(DEFAULT_CENTER, 12, { duration: 0.5 });
  };

  const handleToggleFullscreen = async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // ignore if browser blocks fullscreen
    }
  };

  const mapNode = (
    <div ref={wrapperRef} className={`map-stage ${isFullscreen ? 'is-fullscreen' : ''}`}>
      {showToolbar && (
        <div className="map-toolbar">
          <div className="map-toolbar-group">
            {BASE_LAYERS.map((layer) => (
              <button
                key={layer.id}
                type="button"
                className={`pill-btn ${baseStyle === layer.id ? 'active' : ''}`}
                onClick={() => onBaseStyleChange?.(layer.id)}
              >
                {layer.label}
              </button>
            ))}
          </div>
          <div className="map-toolbar-group">
            <button type="button" className="btn map-ctrl-btn" title="Zoom In" onClick={() => mapRef.current?.zoomIn()}>+</button>
            <button type="button" className="btn map-ctrl-btn" title="Zoom Out" onClick={() => mapRef.current?.zoomOut()}>−</button>
            <button type="button" className="btn map-ctrl-btn" onClick={handleFitAll}>Fit All</button>
            <button type="button" className="btn map-ctrl-btn" onClick={handleResetChennai}>Chennai</button>
            <button type="button" className="btn map-ctrl-btn" onClick={handleToggleFullscreen}>
              {isFullscreen ? 'Exit Full' : 'Fullscreen'}
            </button>
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        className="map-container"
        style={{ height: isFullscreen ? 'calc(100vh - 54px)' : height }}
      />

      {showToolbar && (
        <div className="map-coord-pill mono">
          {cursorCoords
            ? `${cursorCoords.lat.toFixed(4)}, ${cursorCoords.lng.toFixed(4)} · z${zoomLevel}`
            : `Chennai · 13.0475, 80.2376 · z${zoomLevel}`}
        </div>
      )}
    </div>
  );

  if (frameless) return mapNode;

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2>{title}</h2>
          <div className="card-sub">{subtitle}</div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {onBaseStyleChange && (
            <select
              className="input"
              style={{ padding: '4px 8px', fontSize: '0.75rem' }}
              value={baseStyle}
              onChange={(e) => onBaseStyleChange(e.target.value)}
            >
              {BASE_LAYERS.map((layer) => (
                <option key={layer.id} value={layer.id}>{layer.label}</option>
              ))}
            </select>
          )}
          <span className="chip">{hotspots.length} active zone{hotspots.length === 1 ? '' : 's'}</span>
        </div>
      </div>
      {mapNode}
    </div>
  );
}
