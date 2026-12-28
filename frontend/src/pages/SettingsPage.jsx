import React from 'react';
import { api } from '../api.js';
import { LANGUAGES, THEMES, TIMEZONES, formatDateTime } from '../preferences.js';

export default function SettingsPage({
  health,
  sseStatus,
  reviewer,
  onReviewerChange,
  soundEnabled,
  onSoundToggle,
  theme,
  onThemeChange,
  language,
  onLanguageChange,
  timeZone,
  onTimeZoneChange,
  now,
  t,
  totalIncidents,
  seeding,
  onSeedDemo,
  onResetDemo,
}) {
  return (
    <div>
      <p className="page-lead">{t.settings.lead}</p>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <div>
            <h2>{t.settings.displayTitle}</h2>
            <div className="card-sub">Changes apply immediately and are saved in your browser</div>
          </div>
          <span className="chip ok mono">{formatDateTime(now.toISOString(), timeZone)}</span>
        </div>

        <div className="camera-form-grid">
          <label className="form-field">
            <span>{t.sidebar.theme}</span>
            <select className="input" value={theme} onChange={(e) => onThemeChange(e.target.value)}>
              {THEMES.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </label>

          <label className="form-field">
            <span>{t.sidebar.language}</span>
            <select className="input" value={language} onChange={(e) => onLanguageChange(e.target.value)}>
              {LANGUAGES.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </label>

          <label className="form-field">
            <span>{t.sidebar.timeZone}</span>
            <select className="input" value={timeZone} onChange={(e) => onTimeZoneChange(e.target.value)}>
              {TIMEZONES.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="card-sub" style={{ marginTop: 10 }}>
          {t.settings.previewTime}: <strong className="mono">{formatDateTime(now.toISOString(), timeZone)} ({timeZone})</strong>
        </div>
      </div>

      <div className="two-col-grid">
        <div className="card">
          <div className="card-header">
            <h2>{t.settings.operatorTitle}</h2>
          </div>

          <label className="form-field" style={{ marginBottom: 14 }}>
            <span>{t.settings.reviewerLabel}</span>
            <input
              className="input"
              value={reviewer}
              onChange={(e) => onReviewerChange(e.target.value)}
              placeholder="Officer_Rao"
            />
          </label>

          <label className="toggle-row" style={{ cursor: 'pointer' }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t.settings.chimeTitle}</div>
              <div className="card-sub">{t.settings.chimeSub}</div>
            </div>
            <input type="checkbox" checked={soundEnabled} onChange={onSoundToggle} />
          </label>

          {totalIncidents === 0 && (
            <div style={{ marginTop: 16 }}>
              <button className="btn verify" disabled={seeding} onClick={onSeedDemo}>
                {seeding ? 'Seeding…' : t.actions.seedDemo}
              </button>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2>{t.settings.diagnosticsTitle}</h2>
          </div>

          <div className="toggle-row">
            <span>API Base URL</span>
            <span className="mono">{api.baseUrl}</span>
          </div>
          <div className="toggle-row">
            <span>Real-Time SSE Stream</span>
            <span className={`chip ${sseStatus === 'live' ? 'ok' : 'warn'}`}>{sseStatus.toUpperCase()}</span>
          </div>
          <div className="toggle-row">
            <span>Database Backend</span>
            <span className="chip ok">{health?.db_backend?.toUpperCase() || '—'}</span>
          </div>
          <div className="toggle-row">
            <span>Blockchain Ledger</span>
            <span className={`chip ${health?.ledger_simulated ? 'warn' : 'ok'}`}>
              {health ? `${health.ledger_backend.toUpperCase()}${health.ledger_simulated ? ' (SIM)' : ''}` : '—'}
            </span>
          </div>
          <div className="toggle-row">
            <span>Ledger Chain Status</span>
            <span className={`chip ${health?.ledger_chain_valid ? 'ok' : 'danger'}`}>
              {health ? `${health.ledger_chain_valid ? 'VALID' : 'BROKEN'} (${health.ledger_blocks} blocks)` : '—'}
            </span>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-header">
          <div>
            <h2>Database &amp; Demo Reset</h2>
            <div className="card-sub">Useful for resetting Chennai demo incidents before a presentation</div>
          </div>
          <div className="actions-cell">
            <button
              className="btn"
              onClick={() => {
                if (window.confirm('Reset all incidents & alerts and re-seed fresh Chennai demo data?')) {
                  onResetDemo(true);
                }
              }}
            >
              Reset &amp; Reseed Demo
            </button>
            <button
              className="btn reject"
              onClick={() => {
                if (window.confirm('Clear all incidents, alerts, and local ledger records?')) {
                  onResetDemo(false);
                }
              }}
            >
              Clear All Incidents
            </button>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-header">
          <div>
            <h2>Switching to Live PostgreSQL + Hyperledger Fabric 2.5</h2>
            <div className="card-sub">Update <code>.env</code> in the project root and restart Uvicorn</div>
          </div>
        </div>
        <div className="code-block">
{`DB_BACKEND=postgres
POSTGRES_DSN=postgresql://cctvuser:changeme_local_only@localhost:5432/incidentdb
LEDGER_BACKEND=fabric
FABRIC_USE_WSL=true`}
        </div>
      </div>
    </div>
  );
}
