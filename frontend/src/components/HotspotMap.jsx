import React, { useEffect, useRef } from 'react';
import L from '../leafletSetup.js';
import 'leaflet.heat';

const DEFAULT_CENTER = [12.9716, 77.5946];

export default function HotspotMap({ hotspots, cameras }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;
    layerGroupRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Camera reference markers
    cameras.forEach((cam) => {
      L.circleMarker([cam.lat, cam.lng], {
        radius: 5,
        color: '#38bdf8',
        weight: 1.5,
        fillColor: '#0284c7',
        fillOpacity: 0.75,
      })
        .bindPopup(
          `<strong>${cam.camera_id}</strong><br/>${cam.name}<br/><span style="color:#64748b">${cam.area}</span>`
        )
        .addTo(group);
    });

    // Verified crime-hotspot heatmap layer (false alarms and pending alerts excluded server-side)
    if (hotspots.length > 0) {
      const maxCount = Math.max(...hotspots.map((h) => Number(h.count) || 1), 1);
      const heatPoints = hotspots.map((h) => [
        Number(h.lat),
        Number(h.lng),
        Math.max(0.35, Number(h.count) / maxCount),
      ]);

      if (typeof L.heatLayer === 'function') {
        L.heatLayer(heatPoints, {
          radius: 32,
          blur: 22,
          maxZoom: 16,
          gradient: { 0.25: '#0ea5e9', 0.5: '#facc15', 0.8: '#f97316', 1.0: '#ef4444' },
        }).addTo(group);
      }

      hotspots.forEach((h) => {
        L.circleMarker([h.lat, h.lng], {
          radius: 9 + Math.min(Number(h.count) * 2.5, 14),
          color: '#f97316',
          weight: 2,
          fillColor: '#ef4444',
          fillOpacity: 0.25,
        })
          .bindPopup(
            `<strong>${h.area_name} (${h.camera_id})</strong><br/>` +
              `Verified / Investigating: <b>${h.count}</b><br/>` +
              `${h.camera_name}`
          )
          .addTo(group);
      });

      const bounds = L.latLngBounds(hotspots.map((h) => [Number(h.lat), Number(h.lng)]));
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.35), { maxZoom: 13 });
      }
    } else if (cameras.length > 0) {
      const bounds = L.latLngBounds(cameras.map((c) => [Number(c.lat), Number(c.lng)]));
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.25), { maxZoom: 13 });
      }
    }
  }, [hotspots, cameras]);

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2>Verified Crime-Hotspot Map</h2>
          <div className="card-sub">
            Leaflet heatmap built strictly from <strong>VERIFIED</strong> &amp; <strong>UNDER_INVESTIGATION</strong> incidents
          </div>
        </div>
        <span className="chip">{hotspots.length} active zone{hotspots.length === 1 ? '' : 's'}</span>
      </div>
      <div ref={containerRef} className="map-container" />
    </div>
  );
}
