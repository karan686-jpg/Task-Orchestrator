import React from 'react';
import { Play, Sparkles, RotateCw } from 'lucide-react';
import { WORKLOAD_TYPES } from '../constants/workloads';

export default function WorkloadSelector({ selectedWorkload, onSelectWorkload, onLaunch, isLaunching }) {
  return (
    <section className="glass-card workload-selector">
      <div className="section-header">
        <Play size={18} color="#6366f1" />
        <h2>Dispatch Asynchronous Workload</h2>
      </div>

      <div className="workload-options">
        {WORKLOAD_TYPES.map((w) => {
          const Icon = w.icon;
          const isSelected = selectedWorkload === w.id;
          return (
            <div
              key={w.id}
              className={`workload-radio ${isSelected ? 'selected' : ''}`}
              onClick={() => onSelectWorkload(w.id)}
            >
              <div className="workload-meta">
                <div className="workload-icon">
                  <Icon size={20} />
                </div>
                <div>
                  <div className="workload-title">{w.title}</div>
                  <div className="workload-desc">{w.desc}</div>
                </div>
              </div>
              <span className="workload-tag">{w.tag}</span>
            </div>
          );
        })}
      </div>

      <button
        id="launch-task-btn"
        className="btn-primary"
        onClick={onLaunch}
        disabled={isLaunching}
      >
        {isLaunching ? (
          <>
            <RotateCw size={18} className="animate-spin" />
            <span>Issuing Ticket to Redis Queue...</span>
          </>
        ) : (
          <>
            <Sparkles size={18} />
            <span>Launch Heavy Task 🚀</span>
          </>
        )}
      </button>
    </section>
  );
}
