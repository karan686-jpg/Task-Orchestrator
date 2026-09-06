import React from 'react';
import { Terminal } from 'lucide-react';

export default function EventLog({ logs }) {
  return (
    <div className="glass-card console-card">
      <div className="section-header">
        <Terminal size={18} color="#6366f1" />
        <h2>Real-Time Event Stream Log</h2>
      </div>

      <div className="console-box">
        {logs.map((log) => (
          <div key={log.id} className="console-line">
            <span className="log-time">[{log.time}]</span>
            <span className={`log-msg ${log.type}`}>{log.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
