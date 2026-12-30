import React, { useState } from 'react';
import { api } from '../api.js';
import { formatDateTime } from '../preferences.js';

export default function LedgerView({ ledger, timeZone }) {
  const [subTab, setSubTab] = useState('state');
  const [audit, setAudit] = useState(null);
  const [auditing, setAuditing] = useState(false);
  const [auditError, setAuditError] = useState('');

  if (!ledger) return <div className="empty-state">Loading blockchain ledger…</div>;

  const stateEntries = Object.values(ledger.state || {});
  const blocks = [...(ledger.chain || [])].reverse();

  const handleAuditAll = async () => {
    setAuditing(true);
    setAuditError('');
    setSubTab('audit');
    try {
      const res = await api.auditLedger();
      setAudit(res);
    } catch (err) {
      setAuditError(err.message);
    } finally {
      setAuditing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kpi-grid" style={{ marginBottom: 0 }}>
        <div className="kpi-card">
          <div className="kpi-label">Chain Status</div>
          <div className="kpi-value" style={{ fontSize: '1.35rem' }}>
            {ledger.chain_valid ? 'Valid' : 'Tampered'}
          </div>
          <div className="kpi-meta">{ledger.simulated ? 'Local hash-chain (SIM)' : 'Hyperledger Fabric 2.5'}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total Blocks</div>
          <div className="kpi-value">{ledger.block_count}</div>
          <div className="kpi-meta">Append-only entries</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">World State Records</div>
          <div className="kpi-value">{stateEntries.length}</div>
          <div className="kpi-meta">Unique evidence IDs</div>
        </div>
        <div className="kpi-card" style={{ justifyContent: 'center' }}>
          <button className="btn primary" disabled={auditing} onClick={handleAuditAll} style={{ width: '100%' }}>
            {auditing ? 'Auditing…' : 'Audit All Evidence'}
          </button>
          <div className="kpi-meta" style={{ textAlign: 'center' }}>Verify disk, DB &amp; ledger hashes</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="segmented">
            <button type="button" className={`seg-btn ${subTab === 'state' ? 'active' : ''}`} onClick={() => setSubTab('state')}>
              World State ({stateEntries.length})
            </button>
            <button type="button" className={`seg-btn ${subTab === 'blocks' ? 'active' : ''}`} onClick={() => setSubTab('blocks')}>
              Block Log ({blocks.length})
            </button>
            <button type="button" className={`seg-btn ${subTab === 'audit' ? 'active' : ''}`} onClick={() => setSubTab('audit')}>
              Integrity Audit
            </button>
          </div>
        </div>

        {subTab === 'state' && (
          stateEntries.length === 0 ? (
            <div className="empty-state">No records written to the ledger yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Camera</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Authority</th>
                    <th>On-Chain SHA-256</th>
                  </tr>
                </thead>
                <tbody>
                  {stateEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="mono">#{entry.id}</td>
                      <td className="mono">{entry.cameraId}</td>
                      <td style={{ textTransform: 'capitalize' }}>{String(entry.category || '').replaceAll('_', ' ')}</td>
                      <td><span className={`badge ${entry.status}`}>{entry.status}</span></td>
                      <td>{entry.authority || '—'}</td>
                      <td className="mono" title={entry.videoHash}>{String(entry.videoHash || '').slice(0, 18)}…</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {subTab === 'blocks' && (
          blocks.length === 0 ? (
            <div className="empty-state">No local block history available (live Fabric uses peer history queries).</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Block</th>
                    <th>Action</th>
                    <th>Tx ID</th>
                    <th>Prev Hash</th>
                    <th>Block Hash</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {blocks.map((b) => (
                    <tr key={b.tx_id}>
                      <td className="mono">#{b.index}</td>
                      <td className="mono">{b.action}</td>
                      <td className="mono">{b.tx_id}</td>
                      <td className="mono" title={b.prev_hash}>{b.prev_hash.slice(0, 12)}…</td>
                      <td className="mono" title={b.block_hash}>{b.block_hash.slice(0, 12)}…</td>
                      <td className="card-sub">{formatDateTime(b.timestamp, timeZone)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {subTab === 'audit' && (
          <>
            {auditError && <div className="hash-box hash-status-bad">{auditError}</div>}
            {!audit && !auditError && (
              <div className="empty-state">
                Click <strong>Audit All Evidence</strong> to verify every incident clip against the database and blockchain ledger.
              </div>
            )}
            {audit && (
              <div>
                <div className={`hash-box ${audit.all_ok ? 'hash-status-ok' : 'hash-status-bad'}`} style={{ marginTop: 0, marginBottom: 14 }}>
                  <strong>{audit.all_ok ? 'ALL INTACT' : 'ISSUE DETECTED'}</strong> — {audit.verified_count}/{audit.total_incidents} verified · {audit.tampered_count} tampered · {audit.missing_file_count} missing
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Camera</th>
                        <th>Disk File</th>
                        <th>DB = Disk</th>
                        <th>DB = Ledger</th>
                        <th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audit.results.map((r) => (
                        <tr key={r.incident_id}>
                          <td className="mono">#{r.incident_id}</td>
                          <td className="mono">{r.camera_id}</td>
                          <td>{r.file_exists ? 'OK' : 'MISSING'}</td>
                          <td>{r.disk_matches_db === true ? 'MATCH' : r.disk_matches_db === false ? 'MISMATCH' : '—'}</td>
                          <td>{r.db_matches_ledger ? 'MATCH' : 'MISMATCH'}</td>
                          <td>
                            <span className={`badge ${r.verified ? 'VERIFIED' : 'FALSE_ALARM'}`}>
                              {r.verified ? 'INTACT' : r.tampered ? 'TAMPERED' : 'ISSUE'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
