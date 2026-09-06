import React, { useState } from 'react';
import {
  Activity,
  Clock,
  Copy,
  Check,
  RotateCw,
  CheckCircle2,
  AlertTriangle,
  Download,
} from 'lucide-react';

export default function TaskMonitor({ taskData, onRetry, onDownload }) {
  const [copied, setCopied] = useState(false);

  const handleCopyId = (id) => {
    navigator.clipboard.writeText(id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const progress = taskData ? taskData.progress : 0;
  const status = taskData ? taskData.status : null;

  return (
    <section className="glass-card active-monitor">
      <div>
        <div className="section-header">
          <Activity size={18} color="#06b6d4" />
          <h2>Live Worker Telemetry & Progress</h2>
        </div>

        {!taskData ? (
          <div className="task-empty-state">
            <div className="task-empty-icon">
              <Clock size={24} />
            </div>
            <p style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>No Active Task</p>
            <p style={{ fontSize: '0.8rem', marginTop: '0.3rem' }}>
              Select a workload on the left and click <b>Launch Heavy Task</b> to start the asynchronous worker pipeline.
            </p>
          </div>
        ) : (
          <div>
            {/* Job Metadata Header */}
            <div className="job-header-row">
              <div className="job-id-pill">
                <span>ID: {taskData.taskId}</span>
                <button
                  onClick={() => handleCopyId(taskData.taskId)}
                  style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
                  title="Copy Task ID"
                >
                  {copied ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                </button>
              </div>

              <div className={`status-badge ${status}`}>
                {status === 'PROCESSING' && <RotateCw size={12} className="animate-spin" />}
                {status === 'COMPLETED' && <CheckCircle2 size={12} />}
                {status === 'FAILED' && <AlertTriangle size={12} />}
                <span>{status}</span>
              </div>
            </div>

            {/* Dynamic Progress Bar */}
            <div className="progress-section">
              <div className="progress-header">
                <span className="progress-label">Execution Pipeline Progress</span>
                <span className="progress-percentage">{progress}%</span>
              </div>

              <div className="progress-track">
                <div
                  className={`progress-fill ${
                    status === 'COMPLETED' ? 'completed' : status === 'FAILED' ? 'failed' : ''
                  }`}
                  style={{ width: `${progress}%` }}
                ></div>
              </div>
            </div>

            {/* Milestone Indicators */}
            <div className="milestones-row">
              <div className={`milestone-item ${progress >= 0 ? 'done' : ''}`}>
                <span className="milestone-bullet"></span>
                <span>1. Ingested</span>
              </div>
              <div className={`milestone-item ${progress >= 20 ? 'done' : progress > 0 ? 'active' : ''}`}>
                <span className="milestone-bullet"></span>
                <span>2. Redis Queue</span>
              </div>
              <div className={`milestone-item ${progress >= 60 ? 'done' : progress >= 20 ? 'active' : ''}`}>
                <span className="milestone-bullet"></span>
                <span>3. Worker CPU</span>
              </div>
              <div className={`milestone-item ${progress === 100 ? 'done' : ''}`}>
                <span className="milestone-bullet"></span>
                <span>4. Finalized</span>
              </div>
            </div>

            {/* Output or Error Box */}
            {taskData.result && (
              <div
                style={{
                  marginTop: '1.25rem',
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-sm)',
                  background:
                    status === 'FAILED' ? 'rgba(244, 63, 94, 0.08)' : 'rgba(16, 185, 129, 0.08)',
                  border: `1px solid ${
                    status === 'FAILED' ? 'rgba(244, 63, 94, 0.25)' : 'rgba(16, 185, 129, 0.25)'
                  }`,
                  fontSize: '0.82rem',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <b>{status === 'FAILED' ? 'Reason: ' : 'Payload Output: '}</b>
                {taskData.result}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Footer for Monitor */}
      {taskData && (
        <div className="monitor-actions">
          {status === 'COMPLETED' && (
            <button id="download-result-btn" className="btn-download" onClick={onDownload}>
              <Download size={18} />
              <span>Download Your Result (Report.txt)</span>
            </button>
          )}

          {status === 'FAILED' && (
            <button
              id="retry-task-btn"
              className="btn-retry"
              onClick={() => onRetry(taskData.taskId)}
            >
              <RotateCw size={16} />
              <span>Retry Task (POST /tasks/:id/retry)</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
