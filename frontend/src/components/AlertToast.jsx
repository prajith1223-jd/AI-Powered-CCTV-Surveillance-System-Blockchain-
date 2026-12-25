import React from 'react';

export default function AlertToast({ toast, onDismiss }) {
  if (!toast) return null;
  return (
    <div className={`toast ${toast.type || ''}`} role="status">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
        <div>{toast.message}</div>
        <button
          className="btn"
          style={{ padding: '2px 7px', fontSize: '0.7rem' }}
          onClick={onDismiss}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
