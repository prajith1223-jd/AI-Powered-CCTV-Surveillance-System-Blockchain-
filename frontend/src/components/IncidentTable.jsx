import React, { useMemo, useState } from 'react';
import { api } from '../api.js';
import { formatDateTime } from '../preferences.js';

const FILTERS = ['ALL', 'PENDING', 'UNDER_INVESTIGATION', 'VERIFIED', 'FALSE_ALARM'];
const TYPES = ['ALL', 'fight', 'snatching', 'fall', 'crowd_disturbance', 'intrusion'];

export default function IncidentTable({
  incidents,
  cameras,
  filter,
  onFilterChange,
  cameraFilter,
  onCameraFilterChange,
  typeFilter,
  onTypeFilterChange,
  search,
  onSearchChange,
  sortBy,
  onSortByChange,
  reviewer,
  onReviewerChange,
  timeZone,
  busyId,
  onQuickStatus,
  onBulkStatus,
  onSelectIncident,
}) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  const visibleIds = useMemo(() => incidents.map((i) => i.incident_id), [incidents]);
  const activeSelected = useMemo(
    () => selectedIds.filter((id) => visibleIds.includes(id)),
    [selectedIds, visibleIds]
  );
  const allChecked = visibleIds.length > 0 && activeSelected.length === visibleIds.length;

  const csvHref = api.exportCsvUrl({
    status: filter,
    camera_id: cameraFilter,
    incident_type: typeFilter,
    search,
  });

  const hasFilters =
    filter !== 'ALL' ||
    cameraFilter !== 'ALL' ||
    typeFilter !== 'ALL' ||
    search.trim() !== '' ||
    (sortBy && sortBy !== 'newest');

  const toggleAll = () => {
    setSelectedIds(allChecked ? [] : visibleIds);
  };

  const toggleOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulk = async (newStatus) => {
    if (activeSelected.length === 0) return;
    setBulkBusy(true);
    try {
      await onBulkStatus(activeSelected, newStatus);
      setSelectedIds([]);
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="toolbar">
        <div className="filter-pills">
          {FILTERS.map((f) => (
            <button
              key={f}
              className={`pill-btn ${filter === f ? 'active' : ''}`}
              onClick={() => onFilterChange(f)}
            >
              {f.replaceAll('_', ' ')}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', color: 'var(--muted)' }}>
            Reviewer:
            <input
              className="input"
              style={{ width: 130 }}
              value={reviewer}
              onChange={(e) => onReviewerChange(e.target.value)}
              placeholder="Officer_Name"
            />
          </label>
          <a className="btn" href={csvHref} download="sentinelchain_incidents.csv" style={{ textDecoration: 'none' }}>
            Export CSV
          </a>
        </div>
      </div>

      <div className="toolbar" style={{ marginTop: -4 }}>
        <input
          className="input"
          style={{ flex: '1 1 220px', minWidth: 180 }}
          placeholder="Search description, camera, area, or SHA-256 hash…"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select className="input" value={cameraFilter} onChange={(e) => onCameraFilterChange(e.target.value)}>
            <option value="ALL">All Cameras</option>
            {cameras.map((c) => (
              <option key={c.camera_id} value={c.camera_id}>
                {c.camera_id} ({c.area})
              </option>
            ))}
          </select>
          <select className="input" value={typeFilter} onChange={(e) => onTypeFilterChange(e.target.value)}>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t === 'ALL' ? 'All Types' : t.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
          <select className="input" value={sortBy || 'newest'} onChange={(e) => onSortByChange?.(e.target.value)}>
            <option value="newest">Sort: Newest</option>
            <option value="severity">Sort: Highest Severity</option>
            <option value="confidence">Sort: Highest Confidence</option>
            <option value="oldest">Sort: Oldest</option>
          </select>
          {hasFilters && (
            <button
              className="btn reject"
              onClick={() => {
                onFilterChange('ALL');
                onCameraFilterChange('ALL');
                onTypeFilterChange('ALL');
                onSearchChange('');
                onSortByChange?.('newest');
              }}
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {activeSelected.length > 0 && (
        <div className="bulk-bar">
          <span className="mono" style={{ fontSize: '0.78rem' }}>
            {activeSelected.length} selected
          </span>
          <div className="actions-cell">
            <button className="btn primary" disabled={bulkBusy} onClick={() => handleBulk('VERIFIED')}>
              Verify Selected
            </button>
            <button className="btn" disabled={bulkBusy} onClick={() => handleBulk('UNDER_INVESTIGATION')}>
              Investigate Selected
            </button>
            <button className="btn reject" disabled={bulkBusy} onClick={() => handleBulk('FALSE_ALARM')}>
              False Alarm Selected
            </button>
            <button className="btn" disabled={bulkBusy} onClick={() => setSelectedIds([])}>
              Clear
            </button>
          </div>
        </div>
      )}

      {incidents.length === 0 ? (
        <div className="empty-state">
          No incidents match these filters. Run the YOLOv8 detector, open <strong>Simulator &amp; Detector</strong>, or <strong>Seed Demo Data</strong>.
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label="Select all incidents" />
                </th>
                <th>ID</th>
                <th>Camera / Area</th>
                <th>Type</th>
                <th>Severity</th>
                <th>AI Conf.</th>
                <th>Timestamp</th>
                <th>Status</th>
                <th>SHA-256</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((inc) => {
                const checked = activeSelected.includes(inc.incident_id);
                return (
                  <tr key={inc.incident_id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleOne(inc.incident_id)}
                        aria-label={`Select incident ${inc.incident_id}`}
                      />
                    </td>
                    <td className="mono">#{inc.incident_id}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{inc.camera_id}</div>
                      <div className="card-sub">{inc.camera_area}</div>
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>{inc.incident_type.replaceAll('_', ' ')}</td>
                    <td>
                      <span className="chip" style={{ padding: '2px 7px', fontSize: '0.67rem' }}>
                        {inc.severity || 'MEDIUM'}
                      </span>
                    </td>
                    <td className="mono">{Math.round(Number(inc.ai_confidence) * 100)}%</td>
                    <td className="card-sub" style={{ whiteSpace: 'nowrap' }}>{formatDateTime(inc.timestamp, timeZone)}</td>
                    <td>
                      <span className={`badge ${inc.status}`}>{inc.status.replaceAll('_', ' ')}</span>
                    </td>
                    <td className="mono" title={inc.video_hash}>
                      {String(inc.video_hash || '').slice(0, 10)}…
                    </td>
                    <td>
                      <div className="actions-cell">
                        <button className="btn sm" onClick={() => onSelectIncident(inc.incident_id, false)}>
                          Inspect
                        </button>
                        {inc.status !== 'VERIFIED' && (
                          <button
                            className="btn sm verify"
                            disabled={busyId === inc.incident_id}
                            onClick={() => onSelectIncident(inc.incident_id, true)}
                          >
                            Verify
                          </button>
                        )}
                        {inc.status !== 'FALSE_ALARM' && (
                          <button
                            className="btn sm reject"
                            disabled={busyId === inc.incident_id}
                            onClick={() => onQuickStatus(inc.incident_id, 'FALSE_ALARM')}
                          >
                            False Alarm
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
