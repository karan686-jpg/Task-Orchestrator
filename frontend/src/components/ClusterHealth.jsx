import React from 'react';
import { ShieldCheck, Activity, Cpu, Database, AlertCircle } from 'lucide-react';

export default function ClusterHealth({ failedTasksCount = 0, isTaskActive = false }) {
  // Dynamic health calculation: Base 100%, drops 10% per failed task in DLQ
  const healthScore = Math.max(20, 100 - failedTasksCount * 10);
  
  const isHealthy = healthScore >= 80;
  const healthColor = isHealthy ? '#10b981' : healthScore >= 50 ? '#f59e0b' : '#f43f5e';
  const healthStatus = isHealthy ? 'OPTIMAL' : healthScore >= 50 ? 'DEGRADED' : 'CRITICAL';

  return (
    <section className="cluster-health-container">
      {/* Primary Cluster Health Score */}
      <div className="health-score-card">
        <div className="health-badge">
          <span className="live-pulse" style={{ backgroundColor: healthColor }}></span>
          <span style={{ color: healthColor, fontWeight: 700, fontSize: '0.85rem' }}>
            CLUSTER {healthStatus}
          </span>
        </div>
        <div className="score-display">
          <span className="big-score" style={{ color: healthColor }}>{healthScore}%</span>
          <span className="score-subtext">System Reliability Index</span>
        </div>
      </div>

      {/* Real-Time Telemetry Metrics Grid */}
      <div className="telemetry-grid">
        {/* Redis Queue Status */}
        <div className="telemetry-box">
          <div className="telemetry-icon" style={{ background: 'rgba(6, 182, 212, 0.12)', color: '#06b6d4' }}>
            <Database size={16} />
          </div>
          <div>
            <p className="tel-label">Redis Engine</p>
            <p className="tel-value">BullMQ v5 <span className="tel-pill green">Connected</span></p>
          </div>
        </div>

        {/* Worker Node Telemetry */}
        <div className="telemetry-box">
          <div className="telemetry-icon" style={{ background: 'rgba(168, 85, 247, 0.12)', color: '#a855f7' }}>
            <Cpu size={16} />
          </div>
          <div>
            <p className="tel-label">Worker Nodes</p>
            <p className="tel-value">
              1 Node Online {isTaskActive ? <span className="tel-pill cyan">Busy (CPU)</span> : <span className="tel-pill">Idle</span>}
            </p>
          </div>
        </div>

        {/* DLQ / Fault Isolation */}
        <div className="telemetry-box">
          <div className="telemetry-icon" style={{ 
            background: failedTasksCount > 0 ? 'rgba(244, 63, 94, 0.12)' : 'rgba(16, 185, 129, 0.12)', 
            color: failedTasksCount > 0 ? '#f43f5e' : '#10b981' 
          }}>
            {failedTasksCount > 0 ? <AlertCircle size={16} /> : <ShieldCheck size={16} />}
          </div>
          <div>
            <p className="tel-label">Dead Letter Queue</p>
            <p className="tel-value">
              {failedTasksCount === 0 ? '0 Discarded' : `${failedTasksCount} Quarantined`}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
