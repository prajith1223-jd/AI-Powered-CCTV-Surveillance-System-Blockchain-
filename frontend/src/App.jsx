import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import {
  LANGUAGES,
  THEMES,
  TIMEZONES,
  formatClock,
  getTimeZoneShort,
  getTranslations,
} from './preferences.js';
import { NavIcon } from './components/NavIcons.jsx';
import IncidentTable from './components/IncidentTable.jsx';
import IncidentDetailModal from './components/IncidentDetailModal.jsx';
import LedgerView from './components/LedgerView.jsx';
import CamerasView from './components/CamerasView.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import AlertToast from './components/AlertToast.jsx';
import CommandCenterPage from './pages/CommandCenterPage.jsx';
import MapPage from './pages/MapPage.jsx';
import AnalyticsPage from './pages/AnalyticsPage.jsx';
import SimulatorPage from './pages/SimulatorPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

const NAV_GROUPS = [
  {
    key: 'operations',
    items: [
      { id: 'overview', icon: 'dashboard', hash: '#/' },
      { id: 'alerts', icon: 'alerts', hash: '#/alerts' },
      { id: 'map', icon: 'map', hash: '#/map' },
    ],
  },
  {
    key: 'intelligence',
    items: [
      { id: 'analytics', icon: 'analytics', hash: '#/analytics' },
      { id: 'ledger', icon: 'ledger', hash: '#/ledger' },
    ],
  },
  {
    key: 'admin',
    items: [
      { id: 'cameras', icon: 'cameras', hash: '#/cameras' },
      { id: 'simulator', icon: 'simulator', hash: '#/simulator' },
      { id: 'settings', icon: 'settings', hash: '#/settings' },
    ],
  },
];

const ALL_NAV = NAV_GROUPS.flatMap((g) => g.items.map((item) => ({ ...item, groupKey: g.key })));
const VALID_IDS = new Set(ALL_NAV.map((i) => i.id));

function parseRouteFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
  if (!raw) return 'overview';
  return VALID_IDS.has(raw) ? raw : 'overview';
}

function readStored(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function playAlertChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(523.25, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
    osc.onended = () => ctx.close();
  } catch {
    // ignore audio autoplay restrictions
  }
}

function getInitials(name) {
  const parts = String(name || 'OP')
    .replaceAll('_', ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'OP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function App() {
  const [page, setPage] = useState(parseRouteFromHash);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState(() => readStored('sentinelchain_theme', 'dark'));
  const [language, setLanguage] = useState(() => readStored('sentinelchain_lang', 'en'));
  const [timeZone, setTimeZone] = useState(() => readStored('sentinelchain_tz', 'Asia/Kolkata'));
  const [now, setNow] = useState(() => new Date());

  const [health, setHealth] = useState(null);
  const [cameras, setCameras] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [allIncidents, setAllIncidents] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [hotspots, setHotspots] = useState([]);
  const [summary, setSummary] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [cameraFilter, setCameraFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [reviewer, setReviewer] = useState(() => readStored('sentinelchain_reviewer', 'Officer_Rao'));
  const [selectedId, setSelectedId] = useState(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [sseStatus, setSseStatus] = useState('connecting');
  const [liveEvents, setLiveEvents] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [apiError, setApiError] = useState('');
  const [toast, setToast] = useState(null);
  const soundRef = useRef(soundEnabled);
  const tzRef = useRef(timeZone);

  const t = getTranslations(language);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('sentinelchain_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('sentinelchain_lang', language);
    } catch {
      // ignore storage errors
    }
  }, [language]);

  useEffect(() => {
    tzRef.current = timeZone;
    try {
      localStorage.setItem('sentinelchain_tz', timeZone);
    } catch {
      // ignore storage errors
    }
  }, [timeZone]);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem('sentinelchain_reviewer', reviewer);
    } catch {
      // ignore storage errors
    }
  }, [reviewer]);

  useEffect(() => {
    const onHashChange = () => setPage(parseRouteFromHash());
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const navigate = useCallback((targetPage) => {
    const target = ALL_NAV.find((n) => n.id === targetPage);
    if (target && window.location.hash !== target.hash) {
      window.location.hash = target.hash;
    }
    setPage(targetPage);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const showToast = useCallback((message, type = 'ok') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }, []);

  const pushLiveEvent = useCallback((label) => {
    const time = formatClock(new Date(), tzRef.current);
    setLiveEvents((prev) => [{ label, time }, ...prev].slice(0, 12));
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      setApiError('');
      const [h, cams, filteredIncs, recentAll, als, hs, sum, led] = await Promise.all([
        api.health(),
        api.cameras(),
        api.incidents({
          status: filter,
          camera_id: cameraFilter,
          incident_type: typeFilter,
          search,
        }),
        api.incidents({}),
        api.alerts(),
        api.hotspots(),
        api.summary(),
        api.ledger(),
      ]);
      setHealth(h);
      setCameras(cams);
      setIncidents(filteredIncs);
      setAllIncidents(recentAll);
      setAlerts(als);
      setHotspots(hs);
      setSummary(sum);
      setLedger(led);
    } catch (err) {
      setApiError(`Cannot reach FastAPI backend at ${api.baseUrl}: ${err.message}`);
    }
  }, [filter, cameraFilter, typeFilter, search]);

  useEffect(() => {
    refreshAll();
    const timer = window.setInterval(refreshAll, 20000);
    return () => window.clearInterval(timer);
  }, [refreshAll]);

  useEffect(() => {
    if (typeof window.EventSource === 'undefined') return undefined;
    const es = new EventSource(api.eventsUrl);

    es.onopen = () => setSseStatus('live');
    es.onerror = () => setSseStatus('reconnecting');

    es.addEventListener('incident_created', (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        const d = msg.data || {};
        pushLiveEvent(`Alert #${d.incident_id} · ${d.incident_type} at ${d.camera_id}`);
        showToast(
          `[LIVE ALERT] #${d.incident_id} ${d.incident_type} at ${d.camera_id} (${d.camera_area}) — ${Math.round(Number(d.ai_confidence || 0) * 100)}% conf`,
          'ok'
        );
        if (soundRef.current) playAlertChime();
      } catch {
        // ignore parse errors
      }
      refreshAll();
    });

    es.addEventListener('incident_updated', (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        const d = msg.data || {};
        pushLiveEvent(`#${d.incident_id} → ${d.new_status} by ${d.reviewer}`);
      } catch {
        // ignore parse errors
      }
      refreshAll();
    });

    es.addEventListener('camera_updated', (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        const d = msg.data || {};
        pushLiveEvent(`Camera ${d.camera_id} updated`);
      } catch {
        // ignore parse errors
      }
      refreshAll();
    });

    es.addEventListener('demo_seeded', () => {
      pushLiveEvent('Demo dataset loaded');
      refreshAll();
    });

    es.addEventListener('alert_acknowledged', (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        const d = msg.data || {};
        pushLiveEvent(`Alert #${d.alert_id} acknowledged by ${d.reviewer}`);
      } catch {
        // ignore parse errors
      }
      refreshAll();
    });

    return () => {
      es.close();
    };
  }, [refreshAll, showToast, pushLiveEvent]);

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

  const handleBulkStatus = async (incidentIds, newStatus) => {
    try {
      const res = await api.bulkUpdateStatus(incidentIds, newStatus, reviewer || 'Operator_1');
      showToast(`Bulk updated ${res.updated_count} incident(s) to ${newStatus}.`, 'ok');
      await refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAcknowledgeAlert = async (alertId) => {
    try {
      await api.acknowledgeAlert(alertId, reviewer || 'Operator_1');
      showToast(`Dispatch alert #${alertId} acknowledged.`, 'ok');
      await refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleResetDemo = async (reseed) => {
    try {
      const res = await api.resetDemo(reseed);
      showToast(
        reseed ? `Reset complete — seeded ${res.seeded} fresh Chennai demo incidents.` : 'All incidents and local ledger cleared.',
        'ok'
      );
      await refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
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
  const currentMeta = ALL_NAV.find((n) => n.id === page) || ALL_NAV[0];

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${mobileMenuOpen ? 'open' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
      />

      <aside className={`sidebar ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <img src="/favicon.svg" alt="" width="34" height="34" />
          <div>
            <div className="sidebar-brand-title">SentinelChain</div>
            <div className="sidebar-brand-sub">{t.brandSub}</div>
          </div>
        </div>

        {NAV_GROUPS.map((group) => (
          <div key={group.key}>
            <div className="sidebar-group-label">{t.groups[group.key]}</div>
            <nav className="sidebar-nav">
              {group.items.map((item) => (
                <button
                  key={item.id}
                  className={`nav-item ${page === item.id ? 'active' : ''}`}
                  onClick={() => navigate(item.id)}
                >
                  <NavIcon name={item.icon} />
                  <span>{t.nav[item.id]}</span>
                  {item.id === 'alerts' && counts.PENDING > 0 && (
                    <span className="nav-badge">{counts.PENDING}</span>
                  )}
                </button>
              ))}
            </nav>
          </div>
        ))}

        <div className="sidebar-prefs">
          <div className="sidebar-group-label" style={{ padding: 0, marginBottom: 2 }}>
            {t.sidebar.quickPrefs}
          </div>
          <label className="sidebar-pref-row">
            <span>{t.sidebar.theme}</span>
            <select className="input" value={theme} onChange={(e) => setTheme(e.target.value)}>
              {THEMES.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label className="sidebar-pref-row">
            <span>{t.sidebar.language}</span>
            <select className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label className="sidebar-pref-row">
            <span>{t.sidebar.timeZone}</span>
            <select className="input" value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
              {TIMEZONES.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-operator">
            <div className="avatar">{getInitials(reviewer)}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {reviewer || 'Operator_1'}
              </div>
              <div className="card-sub">{t.sidebar.reviewerRole}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className={`chip ${sseStatus === 'live' ? 'ok' : 'warn'}`} style={{ fontSize: '0.68rem', padding: '3px 8px' }}>
              <span className={`live-dot ${sseStatus === 'live' ? 'on' : ''}`} />
              {sseStatus === 'live' ? 'LIVE' : 'SYNC'}
            </span>
            <span className="chip mono" style={{ fontSize: '0.68rem', padding: '3px 8px' }}>
              {formatClock(now, timeZone)} {getTimeZoneShort(timeZone)}
            </span>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="app-header">
          <div className="header-left">
            <button
              className="menu-btn"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              <NavIcon name="menu" />
            </button>
            <div>
              <div className="breadcrumb">{t.groups[currentMeta.groupKey]} / {t.nav[currentMeta.id]}</div>
              <h1 className="page-title">{t.nav[currentMeta.id]}</h1>
            </div>
          </div>

          <div className="topbar-meta">
            <span className="chip mono">{formatClock(now, timeZone)} {getTimeZoneShort(timeZone)}</span>
            {health && (
              <>
                <span className="chip ok">DB: {health.db_backend.toUpperCase()}</span>
                <span className={`chip ${health.ledger_simulated ? 'warn' : 'ok'}`}>
                  Ledger: {health.ledger_backend.toUpperCase()}{health.ledger_simulated ? ' (SIM)' : ''}
                </span>
                <span className={`chip ${health.ledger_chain_valid ? 'ok' : 'danger'}`}>
                  {health.ledger_chain_valid ? 'Chain Valid' : 'Chain Error'} ({health.ledger_blocks})
                </span>
              </>
            )}
            <button className="btn" onClick={() => setPaletteOpen(true)}>
              Search · Ctrl+K
            </button>
            <button className="btn" onClick={() => setSoundEnabled((s) => !s)}>
              {soundEnabled ? t.actions.soundOn : t.actions.soundOff}
            </button>
            <button className="btn" onClick={refreshAll}>{t.actions.refresh}</button>
            {(summary?.total_incidents || 0) === 0 && !apiError && (
              <button className="btn verify" disabled={seeding} onClick={handleSeedDemo}>
                {seeding ? 'Seeding…' : t.actions.seedDemo}
              </button>
            )}
          </div>
        </header>

        <main className="page-content">
          {apiError && (
            <div className="hash-box hash-status-bad" style={{ marginTop: 0, marginBottom: 16 }}>
              {apiError} — Start the backend with <code>python -m uvicorn backend.app:app --reload --port 8000</code>.
            </div>
          )}

          {page === 'overview' && (
            <CommandCenterPage
              health={health}
              summary={summary}
              incidents={allIncidents}
              hotspots={hotspots}
              cameras={cameras}
              alerts={alerts}
              liveEvents={liveEvents}
              t={t}
              busyId={busyId}
              onQuickStatus={handleQuickStatus}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onSelectIncident={setSelectedId}
              onNavigate={navigate}
            />
          )}

          {page === 'alerts' && (
            <div>
              <p className="page-lead">
                Review AI-flagged incidents, run bulk triage, search across cameras or SHA-256 hashes, and export CSV reports.
              </p>
              <IncidentTable
                incidents={incidents}
                cameras={cameras}
                filter={filter}
                onFilterChange={setFilter}
                cameraFilter={cameraFilter}
                onCameraFilterChange={setCameraFilter}
                typeFilter={typeFilter}
                onTypeFilterChange={setTypeFilter}
                search={search}
                onSearchChange={setSearch}
                reviewer={reviewer}
                onReviewerChange={setReviewer}
                timeZone={timeZone}
                busyId={busyId}
                onQuickStatus={handleQuickStatus}
                onBulkStatus={handleBulkStatus}
                onSelectIncident={setSelectedId}
              />
            </div>
          )}

          {page === 'map' && <MapPage hotspots={hotspots} cameras={cameras} />}

          {page === 'analytics' && <AnalyticsPage summary={summary} />}

          {page === 'ledger' && (
            <div>
              <p className="page-lead">
                Immutable chain-of-custody records, append-only transaction blocks, and system-wide SHA-256 tamper verification.
              </p>
              <LedgerView ledger={ledger} timeZone={timeZone} />
            </div>
          )}

          {page === 'cameras' && (
            <div>
              <p className="page-lead">
                Manage connected CCTV endpoints, stream availability, and geospatial coordinates used by the hotspot map.
              </p>
              <CamerasView
                cameras={cameras}
                onChanged={(msg) => {
                  showToast(msg, 'ok');
                  refreshAll();
                }}
              />
            </div>
          )}

          {page === 'simulator' && (
            <SimulatorPage
              cameras={cameras}
              onIncidentCreated={() => refreshAll()}
              onToast={showToast}
            />
          )}

          {page === 'settings' && (
            <SettingsPage
              health={health}
              sseStatus={sseStatus}
              reviewer={reviewer}
              onReviewerChange={setReviewer}
              soundEnabled={soundEnabled}
              onSoundToggle={() => setSoundEnabled((s) => !s)}
              theme={theme}
              onThemeChange={setTheme}
              language={language}
              onLanguageChange={setLanguage}
              timeZone={timeZone}
              onTimeZoneChange={setTimeZone}
              now={now}
              t={t}
              totalIncidents={summary?.total_incidents || 0}
              seeding={seeding}
              onSeedDemo={handleSeedDemo}
              onResetDemo={handleResetDemo}
            />
          )}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        navItems={ALL_NAV.map((n) => ({ ...n, label: t.nav[n.id], group: t.groups[n.groupKey] }))}
        cameras={cameras}
        incidents={allIncidents}
        onNavigate={navigate}
        onSelectIncident={setSelectedId}
        onThemeChange={setTheme}
      />

      {selectedId !== null && (
        <IncidentDetailModal
          incidentId={selectedId}
          cameras={cameras}
          reviewer={reviewer}
          timeZone={timeZone}
          onClose={() => setSelectedId(null)}
          onStatusUpdated={(newStatus) => {
            showToast(`Incident #${selectedId} updated to ${newStatus}.`, 'ok');
            refreshAll();
          }}
          onDeleted={(deletedId) => {
            showToast(`Incident #${deletedId} deleted from database (ledger remains immutable).`, 'ok');
            refreshAll();
          }}
        />
      )}

      <AlertToast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
