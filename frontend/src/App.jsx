import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import HotspotMap from './components/HotspotMap.jsx';
import AnalyticsPanel from './components/AnalyticsPanel.jsx';
import IncidentTable from './components/IncidentTable.jsx';
import IncidentDetailModal from './components/IncidentDetailModal.jsx';
import LedgerView from './components/LedgerView.jsx';
import AlertToast from './components/AlertToast.jsx';

export default function App() {
  const [tab, setTab] = useState('overview');
  const [health, setHealth] = useState(null);
  const [cameras, setCameras] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [hotspots, setHotspots] = useState([]);
  const [summary, setSummary] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [reviewer, setReviewer] = useState('Officer_Rao');
  const [selectedId, setSelectedId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [apiError, setApiError] = useState('');
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'ok') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      setApiError('');
      const [h, cams, incs, hs, sum, led] = await Promise.all([
        api.health(),
        api.cameras(),
        api.incidents(filter),
        api.hotspots(),
        api.summary(),
        api.ledger(),
      ]);
      setHealth(h);
      setCameras(cams);
      setIncidents(incs);
      setHotspots(hs);
      setSummary(sum);
      setLedger(led);
    } catch (err) {
      setApiError(`Cannot reach FastAPI backend at ${api.baseUrl}: ${err.message}`);
    }
  }, [filter]);

  useEffect(() => {
    refreshAll();
    const timer = window.setInterval(refreshAll, 15000);
    return () => window.clearInterval(timer);
  }, [refreshAll]);

  const handleQuickStatus = async (incidentId, newStatus) => {
    setBusyId(incidentId);
    try {
      await api.updateStatus(incidentId, newStatus, reviewer || 'Operator_1', 'Quick review from dashboard');
      showToast(`Incident #${incidentId} marked ${newStatus} and recorded on ledger.`, 'ok');
      await refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await api.seedDemo();
      showToast(res.message || `Seeded ${res.seeded} demo incidents (simulated data).`, 'ok');
      await refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSeeding(false);
    }
  };

  const counts = summary?.by_status || {
    PENDING: 0,
    UNDER_INVESTIGATION: 0,
    VERIFIED: 0,
    FALSE_ALARM: 0,
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <img src="/favicon.svg" alt="" width="34" height="34" />
          <div>
            <h1>SentinelChain CCTV</h1>
            <p>AI Incident Triage · Human Verification · Permissioned Blockchain Evidence · Hotspot Map</p>
          </div>
        </div>
        <div className="topbar-meta">
          {health && (
            <>
              <span className="chip ok">DB: {health.db_backend.toUpperCase()}</span>
              <span className={`chip ${health.ledger_simulated ? 'warn' : 'ok'}`}>
                Ledger: {health.ledger_backend.toUpperCase()}
                {health.ledger_simulated ? ' (SIM)' : ''}
              </span>
              <span className={`chip ${health.ledger_chain_valid ? 'ok' : 'danger'}`}>
                {health.ledger_chain_valid ? 'Chain Valid' : 'Chain Error'} ({health.ledger_blocks})
              </span>
            </>
          )}
          <button className="btn" onClick={refreshAll}>Refresh</button>
          {(summary?.total_incidents || 0) === 0 && !apiError && (
            <button className="btn primary" disabled={seeding} onClick={handleSeedDemo}>
              {seeding ? 'Seeding…' : 'Seed Demo Data'}
            </button>
          )}
        </div>
      </header>

      <div className="disclaimer-banner">
        <span>
          <strong>Human-in-the-loop notice:</strong> Automated detections only flag candidate events for operator review.
          Only <strong>VERIFIED</strong> and <strong>UNDER_INVESTIGATION</strong> incidents appear on the hotspot map.
          Police alerts are simulated.
        </span>
      </div>

      {apiError && (
        <div className="hash-box hash-status-bad" style={{ marginTop: 14 }}>
          {apiError} — Start the backend with <code>uvicorn backend.app:app --reload --port 8000</code>.
        </div>
      )}

      <nav className="tabs">
        <button className={`tab-btn ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>
          Overview &amp; Hotspot Map
        </button>
        <button className={`tab-btn ${tab === 'queue' ? 'active' : ''}`} onClick={() => setTab('queue')}>
          Incident Queue ({counts.PENDING} pending)
        </button>
        <button className={`tab-btn ${tab === 'ledger' ? 'active' : ''}`} onClick={() => setTab('ledger')}>
          Blockchain Audit Ledger
        </button>
      </nav>

      <section className="kpi-grid">
        <div className="card">
          <div className="kpi-label">Total Flagged</div>
          <div className="kpi-value">{summary?.total_incidents ?? 0}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Pending Review</div>
          <div className="kpi-value" style={{ color: 'var(--pending)' }}>{counts.PENDING}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Verified Incidents</div>
          <div className="kpi-value" style={{ color: 'var(--verified)' }}>{counts.VERIFIED}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Under Investigation</div>
          <div className="kpi-value" style={{ color: 'var(--investigating)' }}>{counts.UNDER_INVESTIGATION}</div>
        </div>
        <div className="card">
          <div className="kpi-label">False Alarms Excluded</div>
          <div className="kpi-value" style={{ color: 'var(--false-alarm)' }}>{counts.FALSE_ALARM}</div>
        </div>
      </section>

      {tab === 'overview' && (
        <div className="overview-grid">
          <HotspotMap hotspots={hotspots} cameras={cameras} />
          <AnalyticsPanel summary={summary} />
        </div>
      )}

      {tab === 'queue' && (
        <IncidentTable
          incidents={incidents}
          filter={filter}
          onFilterChange={setFilter}
          reviewer={reviewer}
          onReviewerChange={setReviewer}
          busyId={busyId}
          onQuickStatus={handleQuickStatus}
          onSelectIncident={setSelectedId}
        />
      )}

      {tab === 'ledger' && <LedgerView ledger={ledger} />}

      {selectedId !== null && (
        <IncidentDetailModal
          incidentId={selectedId}
          reviewer={reviewer}
          onClose={() => setSelectedId(null)}
          onStatusUpdated={(newStatus) => {
            showToast(`Incident #${selectedId} updated to ${newStatus}.`, 'ok');
            refreshAll();
          }}
        />
      )}

      <AlertToast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
