import React, { useEffect, useMemo, useRef, useState } from 'react';
import { THEMES } from '../preferences.js';

export default function CommandPalette({
  open,
  onClose,
  navItems,
  cameras,
  incidents,
  onNavigate,
  onSelectIncident,
  onThemeChange,
}) {
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [];

    navItems.forEach((n) => {
      if (!q || n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q)) {
        list.push({
          key: `nav-${n.id}`,
          category: 'Page',
          title: n.label,
          sub: n.group,
          action: () => onNavigate(n.id),
        });
      }
    });

    THEMES.forEach((th) => {
      if (!q || th.label.toLowerCase().includes(q) || 'theme'.includes(q)) {
        list.push({
          key: `theme-${th.id}`,
          category: 'Theme',
          title: `Switch Theme: ${th.label}`,
          sub: 'Display preference',
          action: () => onThemeChange(th.id),
        });
      }
    });

    cameras.forEach((c) => {
      const hay = `${c.camera_id} ${c.name} ${c.area}`.toLowerCase();
      if (q && hay.includes(q)) {
        list.push({
          key: `cam-${c.camera_id}`,
          category: 'Camera',
          title: `${c.camera_id} — ${c.area}`,
          sub: c.name,
          action: () => onNavigate('cameras'),
        });
      }
    });

    incidents.slice(0, 100).forEach((inc) => {
      const hay = `#${inc.incident_id} ${inc.camera_id} ${inc.camera_area} ${inc.incident_type} ${inc.description}`.toLowerCase();
      if (q && hay.includes(q)) {
        list.push({
          key: `inc-${inc.incident_id}`,
          category: 'Incident',
          title: `#${inc.incident_id} · ${inc.incident_type.replaceAll('_', ' ')}`,
          sub: `${inc.camera_id} (${inc.camera_area}) · ${inc.status}`,
          action: () => onSelectIncident(inc.incident_id),
        });
      }
    });

    return list.slice(0, 16);
  }, [query, navItems, cameras, incidents, onNavigate, onSelectIncident, onThemeChange]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 560, padding: 14 }} onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="input"
          style={{ width: '100%', padding: '10px 12px', fontSize: '0.9rem' }}
          placeholder="Jump to page, switch theme, search Chennai camera or incident #…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'Enter' && results.length > 0) {
              results[0].action();
              onClose();
            }
          }}
        />
        <div style={{ marginTop: 10, maxHeight: 340, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
          {results.length === 0 ? (
            <div className="empty-state" style={{ padding: 20 }}>No matching commands, cameras, or incidents.</div>
          ) : (
            results.map((r) => (
              <button
                key={r.key}
                type="button"
                className="zone-card"
                onClick={() => {
                  r.action();
                  onClose();
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: '0.84rem' }}>{r.title}</strong>
                  <span className="chip" style={{ padding: '2px 7px', fontSize: '0.66rem' }}>{r.category}</span>
                </div>
                <div className="card-sub">{r.sub}</div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
