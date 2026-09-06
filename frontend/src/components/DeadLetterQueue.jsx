import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

export default function DeadLetterQueue({ failedTasks, onRetry }) {
  return (
    <div className="glass-card dlq-card">
      <div className="section-header">
        <AlertTriangle size={18} color="#f43f5e" />
        <h2>Dead Letter Queue (Failed Tasks)</h2>
      </div>

      {failedTasks.length === 0 ? (
        <div
          style={{
            padding: '2rem 1rem',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '0.85rem',
          }}
        >
          ✨ Zero unhandled dead tasks. All jobs healthy.
        </div>
      ) : (
        <div className="dlq-list">
          {failedTasks.map((ft) => (
            <div key={ft.taskId} className="dlq-item">
              <div className="dlq-item-meta">
                <span className="dlq-id">ID: {ft.taskId.slice(0, 16)}...</span>
                <span className="dlq-reason">{ft.errorResult || 'Exhausted retry budget'}</span>
              </div>
              <button
                className="btn-mini-retry"
                onClick={() => onRetry(ft.taskId)}
                title="Reset to PENDING and re-queue"
              >
                <RotateCw size={12} />
                <span>Retry</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
