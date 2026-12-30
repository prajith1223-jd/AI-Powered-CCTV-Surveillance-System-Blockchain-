import React, { useMemo } from 'react';
import { api } from '../api.js';
import { getTimeZoneShort } from '../preferences.js';
import AnalyticsPanel from '../components/AnalyticsPanel.jsx';

const TIME_SLOTS = [
  { id: 'night', label: 'Night (00–06)', test: (h) => h >= 0 && h < 6 },
  { id: 'morning', label: 'Morning (06–12)', test: (h) => h >= 6 && h < 12 },
  { id: 'afternoon', label: 'Afternoon (12–18)', test: (h) => h >= 12 && h < 18 },
  { id: 'evening', label: 'Evening (18–24)', test: (h) => h >= 18 && h < 24 },
];

function getHourInTimeZone(iso, timeZone) {
  if (!iso) return 0;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      hour12: false,
    }).formatToParts(d);
    const val = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
    return val === 24 ? 0 : val % 24;
  } catch {
    return d.getHours();
  }
}

export default function AnalyticsPage({ summary, performance, timeZone = 'Asia/Kolkata' }) {
  const counts = summary?.by_status || { PENDING: 0, UNDER_INVESTIGATION: 0, VERIFIED: 0, FALSE_ALARM: 0 };
  const total = summary?.total_incidents || 0;
  const reviewed = counts.VERIFIED + counts.UNDER_INVESTIGATION + counts.FALSE_ALARM;
  const verifyRate = reviewed > 0 ? Math.round(((counts.VERIFIED + counts.UNDER_INVESTIGATION) / reviewed) * 100) : 0;
  const falseAlarmRate = reviewed > 0 ? Math.round((counts.FALSE_ALARM / reviewed) * 100) : 0;
  const pct = (val) => (total > 0 ? (val / total) * 100 : 0);

  const bands = performance?.confidence_bands || { high_80_plus: 0, medium_65_79: 0, low_under_65: 0 };
  const sev = performance?.severity_counts || { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  const reliability = performance?.camera_reliability || [];
  const areaRisk = performance?.area_risk_ranking || [];
  const verifiedEvents = performance?.verified_events || [];
  const dispatch = performance?.dispatch_metrics || {
    total_alerts: 0,
    open_alerts: 0,
    acknowledged_alerts: 0,
    avg_ack_seconds: null,
  };

  const tzLabel = getTimeZoneShort(timeZone);

  // Build 24-hour risk-weighted chart AND Area × Time-of-Day matrix in the user's selected time zone
  const { hourlyRisk, peakHour, areaTimeMatrix, maxCellScore } = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      count: 0,
      score: 0,
    }));
    const matrix = {};
    let maxCell = 1;

    verifiedEvents.forEach((ev) => {
      const h = getHourInTimeZone(ev.timestamp, timeZone);
      const w = Number(ev.weight) || 1;
      hours[h].count += 1;
      hours[h].score += w;

      const area = ev.area || 'Unknown';
      if (!matrix[area]) {
        matrix[area] = { area, totalScore: 0, night: 0, morning: 0, afternoon: 0, evening: 0 };
      }
      matrix[area].totalScore += w;
      const slot = TIME_SLOTS.find((s) => s.test(h)) || TIME_SLOTS[0];
      matrix[area][slot.id] += w;
      if (matrix[area][slot.id] > maxCell) maxCell = matrix[area][slot.id];
    });

    const peak = hours.reduce((best, cur) => (cur.score > best.score ? cur : best), hours[0]);
    const rows = Object.values(matrix)
      .sort((a, b) => b.totalScore - a.totalScore)
      .slice(0, 8);

    return {
      hourlyRisk: hours,
      peakHour: peak && peak.score > 0 ? peak : null,
      areaTimeMatrix: rows,
      maxCellScore: maxCell,
    };
  }, [verifiedEvents, timeZone]);

  const maxHourlyScore = Math.max(...hourlyRisk.map((x) => x.score), 1);

  return (
    <div>
      <p className="page-lead">
        High-risk area scoring, peak-risk time analysis ({tzLabel}), AI camera reliability, and CSV intelligence exports.
      </p>

      <section className="kpi-grid-5">
        <div className="kpi-card">
          <div className="kpi-label">Total Incidents</div>
          <div className="kpi-value">{total}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Highest Risk Area</div>
          <div className="kpi-value" style={{ fontSize: '1.15rem' }}>
            {areaRisk[0]?.area || '—'}
          </div>
          <div className="kpi-meta">{areaRisk[0] ? `Score ${areaRisk[0].risk_score}/100` : 'No data'}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Peak Risk Time ({tzLabel})</div>
          <div className="kpi-value" style={{ fontSize: '1.25rem' }}>
            {peakHour ? peakHour.label : '—'}
          </div>
          <div className="kpi-meta">{peakHour ? `${peakHour.count} verified event(s)` : 'No data'}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Confirmed Rate</div>
          <div className="kpi-value">{verifyRate}%</div>
          <div className="kpi-meta">{falseAlarmRate}% false alarms</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Avg Dispatch Ack</div>
          <div className="kpi-value" style={{ fontSize: '1.45rem' }}>
            {dispatch.avg_ack_seconds !== null ? `${dispatch.avg_ack_seconds}s` : '—'}
          </div>
          <div className="kpi-meta">{dispatch.open_alerts} open alert(s)</div>
        </div>
      </section>

      {/* Primary Charts Row: High-Risk Areas + High-Risk Time */}
      <div className="two-col-grid" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card-header">
            <div>
              <h2>High-Risk Areas (Severity-Weighted)</h2>
              <div className="card-sub">Ranked 0–100 from verified incident count × severity weight</div>
            </div>
            <span className="chip">{areaRisk.length} zones</span>
          </div>

          {areaRisk.length === 0 ? (
            <div className="empty-state">No verified area-risk data yet.</div>
          ) : (
            <div className="bar-list">
              {areaRisk.slice(0, 8).map((a) => (
                <div key={a.area}>
                  <div className="bar-row-top">
                    <span>
                      <strong>{a.area}</strong>{' '}
                      <span className="card-sub">({a.incident_count} verified · top: {a.top_type.replaceAll('_', ' ')})</span>
                    </span>
                    <span className="mono">
                      {a.risk_score}/100 · {a.risk_level}
                    </span>
                  </div>
                  <div className="bar-track" style={{ height: 10 }}>
                    <div className="bar-fill" style={{ width: `${Math.max(8, a.risk_score)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2>High-Risk Time Chart ({tzLabel})</h2>
              <div className="card-sub">24-hour weighted severity risk profile of verified incidents</div>
            </div>
            {peakHour && <span className="chip">Peak: {peakHour.label}</span>}
          </div>

          {verifiedEvents.length === 0 ? (
            <div className="empty-state">No verified incident timestamps yet.</div>
          ) : (
            <div>
              <div className="risk-hour-chart" role="img" aria-label={`Hourly risk score chart in ${tzLabel}`}>
                {hourlyRisk.map((h) => {
                  const hPct = h.score > 0 ? Math.max(14, Math.round((h.score / maxHourlyScore) * 100)) : 4;
                  const isPeak = peakHour && h.hour === peakHour.hour;
                  return (
                    <div
                      key={h.hour}
                      className="hourly-col"
                      title={`${h.label} ${tzLabel} — ${h.count} verified incident(s), risk weight ${h.score}`}
                    >
                      <div
                        className={`hourly-bar ${h.score > 0 ? 'has-data' : ''} ${isPeak ? 'is-peak' : ''}`}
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
              <div className="slot-summary-grid">
                {TIME_SLOTS.map((slot) => {
                  const slotScore = hourlyRisk
                    .filter((h) => slot.test(h.hour))
                    .reduce((acc, h) => acc + h.score, 0);
                  const slotCount = hourlyRisk
                    .filter((h) => slot.test(h.hour))
                    .reduce((acc, h) => acc + h.count, 0);
                  return (
                    <div key={slot.id} className="slot-summary-box">
                      <div className="card-sub">{slot.label}</div>
                      <div className="mono" style={{ fontWeight: 700, marginTop: 2 }}>
                        {slotCount} · w{slotScore}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Area × Time-of-Day Risk Heatmap Matrix */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <div>
            <h2>Area × Time-of-Day Risk Matrix ({tzLabel})</h2>
            <div className="card-sub">Darker/brighter cells indicate higher severity-weighted verified incident density</div>
          </div>
        </div>

        {areaTimeMatrix.length === 0 ? (
          <div className="empty-state">Verify incidents to populate the area-time matrix.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Area</th>
                  {TIME_SLOTS.map((slot) => (
                    <th key={slot.id} style={{ textAlign: 'center' }}>{slot.label}</th>
                  ))}
                  <th style={{ textAlign: 'right' }}>Total Weight</th>
                </tr>
              </thead>
              <tbody>
                {areaTimeMatrix.map((row) => (
                  <tr key={row.area}>
                    <td style={{ fontWeight: 600 }}>{row.area}</td>
                    {TIME_SLOTS.map((slot) => {
                      const val = row[slot.id] || 0;
                      const opacity = val > 0 ? 0.18 + (val / maxCellScore) * 0.72 : 0;
                      return (
                        <td key={slot.id} style={{ textAlign: 'center' }}>
                          <div
                            className="matrix-cell mono"
                            style={{
                              background: val > 0 ? `rgba(var(--matrix-rgb), ${opacity.toFixed(2)})` : 'var(--surface-subtle)',
                              color: val / maxCellScore >= 0.55 ? 'var(--matrix-ink-strong)' : 'var(--text)',
                            }}
                          >
                            {val > 0 ? val : '—'}
                          </div>
                        </td>
                      );
                    })}
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{row.totalScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Supporting Breakdown + Exports */}
      <div className="two-col-grid" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <div>
                <h2>Triage Status Distribution</h2>
                <div className="card-sub">Share of all flagged incidents by review state</div>
              </div>
            </div>
            <div className="status-stack">
              <div style={{ width: `${pct(counts.VERIFIED)}%`, background: 'var(--verified)' }} />
              <div style={{ width: `${pct(counts.UNDER_INVESTIGATION)}%`, background: 'var(--investigating)' }} />
              <div style={{ width: `${pct(counts.PENDING)}%`, background: 'var(--pending)' }} />
              <div style={{ width: `${pct(counts.FALSE_ALARM)}%`, background: 'var(--false-alarm)' }} />
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 12, fontSize: '0.78rem' }}>
              <span>Verified ({counts.VERIFIED})</span>
              <span>Investigating ({counts.UNDER_INVESTIGATION})</span>
              <span>Pending ({counts.PENDING})</span>
              <span>False Alarm ({counts.FALSE_ALARM})</span>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2>AI Confidence &amp; Severity</h2>
                <div className="card-sub">Tune YOLOv8 detection thresholds</div>
              </div>
            </div>
            <div className="toggle-row">
              <span>High Confidence (≥ 80%)</span>
              <span className="chip">{bands.high_80_plus}</span>
            </div>
            <div className="toggle-row">
              <span>Medium Confidence (65% – 79%)</span>
              <span className="chip">{bands.medium_65_79}</span>
            </div>
            <div className="toggle-row">
              <span>Low Confidence (&lt; 65%)</span>
              <span className="chip">{bands.low_under_65}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <span className="chip">CRITICAL: {sev.CRITICAL || 0}</span>
              <span className="chip">HIGH: {sev.HIGH || 0}</span>
              <span className="chip">MEDIUM: {sev.MEDIUM || 0}</span>
              <span className="chip">LOW: {sev.LOW || 0}</span>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2>Download CSV Reports</h2>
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

      <div className="card">
        <div className="card-header">
          <div>
            <h2>Per-Camera AI Reliability &amp; Precision</h2>
            <div className="card-sub">Identifies noisy cameras with elevated false-alarm rates</div>
          </div>
        </div>
        {reliability.length === 0 ? (
          <div className="empty-state">No incident data yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Camera</th>
                  <th>Area</th>
                  <th>Total</th>
                  <th>Verified</th>
                  <th>False Alarm</th>
                  <th>Pending</th>
                  <th>Avg AI Conf.</th>
                  <th>Precision</th>
                </tr>
              </thead>
              <tbody>
                {reliability.map((row) => (
                  <tr key={row.camera_id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{row.camera_id}</td>
                    <td>{row.area}</td>
                    <td className="mono">{row.total}</td>
                    <td className="mono">{row.verified}</td>
                    <td className="mono">{row.false_alarm}</td>
                    <td className="mono">{row.pending}</td>
                    <td className="mono">{row.avg_confidence_pct}%</td>
                    <td className="mono">{row.precision_pct !== null ? `${row.precision_pct}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
