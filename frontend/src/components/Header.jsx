import React from 'react';
import { Layers, Server, ExternalLink } from 'lucide-react';

export default function Header() {
  return (
    <header className="app-header">
      <div className="brand-group">
        <div className="brand-icon">
          <Layers size={26} />
        </div>
        <div>
          <h1 className="brand-title">Task Orchestrator</h1>
          <p className="brand-subtitle">Distributed Asynchronous Queue & Worker Architecture</p>
        </div>
      </div>

      <div className="header-badges">
        <div className="telemetry-chip">
          <span className="pulse-dot"></span>
          <span>API: Port 5000</span>
        </div>

        <a
          href="http://localhost:5000/admin/queues"
          target="_blank"
          rel="noreferrer"
          className="telemetry-chip"
          style={{ textDecoration: 'none', cursor: 'pointer' }}
          title="Open Bull-Board Dashboard (admin / supersecretpassword123)"
        >
          <Server size={14} color="#06b6d4" />
          <span>Bull-Board UI</span>
          <ExternalLink size={12} />
        </a>
      </div>
    </header>
  );
}
