import React from 'react';
import { api } from '../api.js';
import AnalyticsPanel from '../components/AnalyticsPanel.jsx';

export default function AnalyticsPage({ summary }) {
  const counts = summary?.by_status || {
    PENDING: 0,
    UNDER_INVESTIGATION: 0,
    VERIFIED: 0,
    FALSE_ALARM: 0,
  };
  const total = summary?.total_incidents || 0;
  const reviewed = counts.VERIFIED + counts.UNDER_INVESTIGATION + counts.FALSE_ALARM;
  const verifyRate = reviewed > 0 ? Math.round(((counts.VERIFIED + counts.UNDER_INVESTIGATION) / reviewed) * 100) : 0;
  const falseAlarmRate = reviewed > 0 ? Math.round((counts.FALSE_ALARM / reviewed) * 100) : 0;

  const pct = (val) => (total > 0 ? (val / total) * 100 : 0);

  return (
    <div>
      <p className="page-lead">
        Crime-pattern breakdown, human verification accuracy metrics, peak-hour trends, and downloadable CSV intelligence reports.
      </p>

      <section className="kpi-grid" style={{ marginTop: 0, marginBottom: 16 }}>
        <div className="card">
          <div className="kpi-label">Total Incidents</div>
          <div className="kpi-value">{total}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Human Reviewed</div>
          <div className="kpi-value">{reviewed}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Confirmed Rate</div>
          <div className="kpi-value" style={{ color: 'var(--verified)' }}>{verifyRate}%</div>
        </div>
        <div className="card">
          <div className="kpi-label">False-Alarm Rate</div>
          <div className="kpi-value" style={{ color: 'var(--false-alarm)' }}>{falseAlarmRate}%</div>
        </div>
      </section>

      <div className="two-col-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <div>
                <h2>Triage Status Distribution</h2>
                <div className="card-sub">Share of all flagged incidents by human review state</div>
              </div>
            </div>
            <div className="status-stack">
              <div style={{ width: `${pct(counts.VERIFIED)}%`, background: 'var(--verified)' }} title={`Verified: ${counts.VERIFIED}`} />
              <div style={{ width: `${pct(counts.UNDER_INVESTIGATION)}%`, background: 'var(--investigating)' }} title={`Investigating: ${counts.UNDER_INVESTIGATION}`} />
              <div style={{ width: `${pct(counts.PENDING)}%`, background: 'var(--pending)' }} title={`Pending: ${counts.PENDING}`} />
              <div style={{ width: `${pct(counts.FALSE_ALARM)}%`, background: 'var(--false-alarm)' }} title={`False Alarm: ${counts.FALSE_ALARM}`} />
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 12, fontSize: '0.78rem' }}>
              <span><strong style={{ color: 'var(--verified)' }}>●</strong> Verified ({counts.VERIFIED})</span>
              <span><strong style={{ color: 'var(--investigating)' }}>●</strong> Investigating ({counts.UNDER_INVESTIGATION})</span>
              <span><strong style={{ color: 'var(--pending)' }}>●</strong> Pending ({counts.PENDING})</span>
              <span><strong style={{ color: 'var(--false-alarm)' }}>●</strong> False Alarm ({counts.FALSE_ALARM})</span>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2>Download CSV Reports</h2>
                <div className="card-sub">Formula-injection protected exports for spreadsheets &amp; briefings</div>
              </div>
            </div>
            <div className="quick-link-grid" style={{ marginTop: 4 }}>
              <a className="zone-card" href={api.exportCsvUrl()} download="all_incidents.csv" style={{ textDecoration: 'none' }}>
                <div style={{ fontWeight: 600 }}>All Incidents</div>
                <div className="card-sub">{total} record(s)</div>
              </a>
              <a className="zone-card" href={api.exportCsvUrl({ status: 'VERIFIED' })} download="verified_incidents.csv" style={{ textDecoration: 'none' }}>
                <div style={{ fontWeight: 600 }}>Verified Only</div>
                <div className="card-sub">{counts.VERIFIED} record(s)</div>
              </a>
              <a className="zone-card" href={api.exportCsvUrl({ status: 'PENDING' })} download="pending_incidents.csv" style={{ textDecoration: 'none' }}>
                <div style={{ fontWeight: 600 }}>Pending Review</div>
                <div className="card-sub">{counts.PENDING} record(s)</div>
              </a>
              <a className="zone-card" href={api.exportCsvUrl({ status: 'FALSE_ALARM' })} download="false_alarms.csv" style={{ textDecoration: 'none' }}>
                <div style={{ fontWeight: 600 }}>False Alarms</div>
                <div className="card-sub">{counts.FALSE_ALARM} record(s)</div>
              </a>
            </div>
          </div>
        </div>

        <AnalyticsPanel summary={summary} />
      </div>
    </div>
  );
}
