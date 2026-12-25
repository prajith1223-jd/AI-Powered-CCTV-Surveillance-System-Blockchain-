import React from 'react';

export default function LedgerView({ ledger }) {
  if (!ledger) return <div className="empty-state">Loading blockchain ledger…</div>;

  const stateEntries = Object.values(ledger.state || {});
  const blocks = [...(ledger.chain || [])].reverse();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h2>Ledger Status &amp; Integrity</h2>
            <div className="card-sub">
              {ledger.simulated
                ? 'Running local hash-chained JSON ledger fallback (switch LEDGER_BACKEND=fabric for live Hyperledger Fabric 2.5).'
                : 'Connected to live Hyperledger Fabric permissioned channel.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className={`chip ${ledger.chain_valid ? 'ok' : 'danger'}`}>
              Chain: {ledger.chain_valid ? 'VALID' : `BROKEN @ #${ledger.broken_at_block}`}
            </span>
            <span className="chip">{ledger.block_count} blocks</span>
            {ledger.simulated && <span className="chip warn">SIMULATED LOCAL LEDGER</span>}
          </div>
        </div>

        <h3 style={{ fontSize: '0.9rem', margin: '10px 0 8px' }}>World State ({stateEntries.length} incidents)</h3>
        {stateEntries.length === 0 ? (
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
                    <td>{entry.category}</td>
                    <td><span className={`badge ${entry.status}`}>{entry.status}</span></td>
                    <td>{entry.authority || '—'}</td>
                    <td className="mono">{String(entry.videoHash || '').slice(0, 18)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {blocks.length > 0 && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2>Append-Only Transaction Blocks</h2>
              <div className="card-sub">Every block cryptographically links to prev_hash</div>
            </div>
          </div>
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
                    <td className="card-sub">{new Date(b.timestamp).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
