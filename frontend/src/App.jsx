import React, { useState, useEffect } from 'react';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:5000';

export default function App() {
  const [sseConnected, setSseConnected] = useState(false);
  const [taskData, setTaskData] = useState(null);
  const [failedTasks, setFailedTasks] = useState([]);
  const [lastKey, setLastKey] = useState(null);
  const [banner, setBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  const fetchFailedTasks = async () => {
    try {
      const res = await fetch(`${API_BASE}/tasks/failed`);
      if (res.ok) {
        const data = await res.json();
        setFailedTasks(data.tasks || []);
      }
    } catch (err) {
      console.warn('Failed to fetch DLQ:', err.message);
    }
  };

  useEffect(() => {
    fetchFailedTasks();

    // Real-time Server-Sent Events (SSE) stream pushed via Redis Pub/Sub (zero HTTP polling)
    const es = new EventSource(`${API_BASE}/tasks/events/stream`);

    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === 'CONNECTED') return;

        if (payload.taskId) {
          setTaskData((prev) =>
            prev && String(prev.taskId) === String(payload.taskId)
              ? { ...prev, ...payload }
              : prev
          );
        }

        if (payload.status === 'FAILED') {
          fetchFailedTasks();
          setBanner({ text: `Task ${payload.taskId} moved to MongoDB DLQ after 3 retries.`, type: 'error' });
        } else if (payload.status === 'COMPLETED') {
          setBanner({ text: `Task ${payload.taskId} completed. PDF ready for download.`, type: 'success' });
        }
      } catch (err) {
        console.warn('Invalid SSE payload:', err);
      }
    };

    return () => es.close();
  }, []);

  const dispatchTask = async (type, reuseKey = null) => {
    setBusy(true);
    const idempotencyKey = reuseKey || `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    try {
      const res = await fetch(`${API_BASE}/tasks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ type, payload: { requestedAt: new Date().toISOString() } }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');

      setLastKey(idempotencyKey);
      if (data.isDuplicate) {
        setBanner({ text: `Idempotent Replay (200 OK): Reused task ${data.taskId}`, type: 'warn' });
      } else {
        setTaskData({ taskId: data.taskId, status: 'PENDING', progress: 0, result: null });
        setBanner({ text: `Queued (201 Created): Task ${data.taskId}`, type: 'info' });
      }
    } catch (err) {
      setBanner({ text: err.message, type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const retryTask = async (taskId) => {
    try {
      const res = await fetch(`${API_BASE}/tasks/${taskId}/retry`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Retry failed');

      setTaskData({ taskId, status: 'PENDING', progress: 0, result: null });
      setBanner({ text: `Task ${taskId} resurrected from DLQ and re-queued.`, type: 'info' });
      fetchFailedTasks();
    } catch (err) {
      setBanner({ text: err.message, type: 'error' });
    }
  };

  return (
    <div className="container">
      <header className="header">
        <div>
          <h1>Distributed Task Orchestrator</h1>
          <p className="subtitle">Express + Redis Atomic Idempotency + BullMQ + SSE</p>
        </div>
        <span className={`badge ${sseConnected ? 'online' : 'offline'}`}>
          {sseConnected ? 'SSE Live (Redis Pub/Sub)' : 'SSE Disconnected'}
        </span>
      </header>

      {banner && <div className={`banner ${banner.type}`}>{banner.text}</div>}

      <div className="grid">
        <section className="card">
          <h2>1. Task Ingestion</h2>
          <p className="desc">
            POST /tasks acquires an atomic 24h Redis key (SET NX EX), saves PENDING to MongoDB, and enqueues to BullMQ.
          </p>
          <div className="actions">
            <button className="btn primary" disabled={busy} onClick={() => dispatchTask('pdf-report')}>
              Dispatch PDF Task
            </button>
            <button
              className="btn secondary"
              disabled={busy || !lastKey}
              onClick={() => dispatchTask('pdf-report', lastKey)}
            >
              Replay Same Idempotency Key
            </button>
            <button className="btn danger" disabled={busy} onClick={() => dispatchTask('fail-demo')}>
              Simulate Worker Failure (DLQ)
            </button>
          </div>
        </section>

        <section className="card">
          <h2>2. Real-Time SSE Telemetry</h2>
          {!taskData ? (
            <p className="empty">No active task. Dispatch one to stream live progress without polling.</p>
          ) : (
            <div className="telemetry">
              <div className="row">
                <span className="mono">{taskData.taskId}</span>
                <span className={`pill ${taskData.status?.toLowerCase()}`}>{taskData.status}</span>
              </div>
              <div className="progress-bar">
                <div className="progress-fill" style={{ width: `${taskData.progress || 0}%` }} />
              </div>
              <div className="row">
                <span>Progress</span>
                <span className="mono">{taskData.progress || 0}%</span>
              </div>
              {taskData.result && <div className="result">{taskData.result}</div>}
              {taskData.status === 'COMPLETED' && (
                <a
                  className="btn success"
                  href={`${API_BASE}/tasks/${taskData.taskId}/download`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Download Generated PDF
                </a>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <div className="row">
          <h2>3. MongoDB Dead Letter Queue (DLQ)</h2>
          <button className="btn small" onClick={fetchFailedTasks}>Refresh</button>
        </div>
        {failedTasks.length === 0 ? (
          <p className="empty">No failed tasks in DLQ.</p>
        ) : (
          <div className="dlq-list">
            {failedTasks.map((t) => (
              <div key={t.taskId} className="dlq-item">
                <div>
                  <div className="mono">{t.taskId}</div>
                  <div className="error-msg">{t.errorResult}</div>
                </div>
                <button className="btn warn small" onClick={() => retryTask(t.taskId)}>
                  Retry
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
