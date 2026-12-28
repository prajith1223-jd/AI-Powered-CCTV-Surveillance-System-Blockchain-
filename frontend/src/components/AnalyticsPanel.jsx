import React from 'react';

function BarList({ items, labelKey, valueKey, emptyText }) {
  if (!items || items.length === 0) {
    return <div className="empty-state">{emptyText}</div>;
  }
  const maxVal = Math.max(...items.map((x) => Number(x[valueKey]) || 0), 1);
  return (
    <div className="bar-list">
      {items.map((item) => {
        const val = Number(item[valueKey]) || 0;
        const pct = Math.round((val / maxVal) * 100);
        return (
          <div key={String(item[labelKey])}>
            <div className="bar-row-top">
              <span>{item[labelKey]}</span>
              <span className="mono">{val}</span>
            </div>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function HourlySparkBars({ items }) {
  if (!items || items.length === 0) return null;
  const maxVal = Math.max(...items.map((x) => Number(x.count) || 0), 1);
  const total = items.reduce((acc, x) => acc + (Number(x.count) || 0), 0);
  if (total === 0) {
    return <div className="empty-state">No verified activity timeline yet.</div>;
  }
  return (
    <div>
      <div className="hourly-chart" role="img" aria-label="Verified incidents by hour of day (UTC)">
        {items.map((item) => {
          const val = Number(item.count) || 0;
          const hPct = val > 0 ? Math.max(12, Math.round((val / maxVal) * 100)) : 4;
          return (
            <div key={item.hour} className="hourly-col" title={`${item.hour} UTC — ${val} incident(s)`}>
              <div
                className={`hourly-bar ${val > 0 ? 'has-data' : ''}`}
                style={{ height: `${hPct}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="hourly-axis mono">
        <span>00h</span>
        <span>06h</span>
        <span>12h</span>
        <span>18h</span>
        <span>23h</span>
      </div>
    </div>
  );
}

export default function AnalyticsPanel({ summary }) {
  const byType = summary?.verified_by_type || [];
  const byArea = (summary?.verified_by_area || []).filter((a) => a.count > 0);
  const hourly = summary?.hourly_trend || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h2>Verified by Incident Type</h2>
            <div className="card-sub">Excludes pending &amp; false alarms</div>
          </div>
        </div>
        <BarList
          items={byType}
          labelKey="type"
          valueKey="count"
          emptyText="No verified incidents yet."
        />
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2>Top Hotspot Areas</h2>
            <div className="card-sub">Aggregated from PostgreSQL / SQLite</div>
          </div>
        </div>
        <BarList
          items={byArea.map((a) => ({ label: `${a.area} (${a.camera_id})`, count: a.count }))}
          labelKey="label"
          valueKey="count"
          emptyText="Verify incidents to populate hotspots."
        />
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2>Peak Activity Hours (UTC)</h2>
            <div className="card-sub">24-hour distribution of verified incidents</div>
          </div>
        </div>
        <HourlySparkBars items={hourly} />
      </div>
    </div>
  );
}
