import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import ClusterHealth from './components/ClusterHealth';
import WorkloadSelector from './components/WorkloadSelector';
import TaskMonitor from './components/TaskMonitor';
import DeadLetterQueue from './components/DeadLetterQueue';
import EventLog from './components/EventLog';
import { WORKLOAD_TYPES } from './constants/workloads';
import { submitTask, getFailedTasks, retryTask } from './services/api';
import { useTaskStream } from './hooks/useTaskStream';

export default function App() {
  const [selectedWorkload, setSelectedWorkload] = useState(WORKLOAD_TYPES[0].id);
  const [isLaunching, setIsLaunching] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState(null);
  const [taskData, setTaskData] = useState(null);
  const [failedTasks, setFailedTasks] = useState([]);
  const [logs, setLogs] = useState([
    { id: 1, time: new Date().toLocaleTimeString(), text: 'Task Orchestrator UI initialized with Live SSE Stream.', type: 'info' },
  ]);

  const addLog = (text, type = 'info') => {
    setLogs((prev) => [
      { id: Date.now() + Math.random(), time: new Date().toLocaleTimeString(), text, type },
      ...prev.slice(0, 49),
    ]);
  };

  // Load failed tasks from Dead Letter Queue
  const refreshFailedTasks = async () => {
    try {
      const tasks = await getFailedTasks();
      setFailedTasks(tasks);
    } catch (err) {
      console.warn('Could not load DLQ tasks:', err);
    }
  };

  useEffect(() => {
    refreshFailedTasks();
  }, []);

  // Use Real-Time Server-Sent Events (SSE) stream for instant updates
  const { isSseConnected } = useTaskStream({
    activeTaskId,
    onUpdate: (data) => {
      setTaskData((prev) => ({ ...prev, ...data }));
      addLog(
        `Task ${activeTaskId} [${data.status}] — Progress: ${data.progress}%`,
        data.status === 'COMPLETED' ? 'success' : data.status === 'FAILED' ? 'error' : 'info'
      );
    },
    onComplete: (data) => {
      setTaskData((prev) => ({ ...prev, ...data, status: 'COMPLETED', progress: 100 }));
      addLog(`🎉 Task ${activeTaskId} successfully finished execution!`, 'success');
    },
    onFail: (data) => {
      setTaskData((prev) => ({ ...prev, ...data, status: 'FAILED' }));
      addLog(`⚠️ Task ${activeTaskId} exhausted all retries and landed in DLQ!`, 'error');
      refreshFailedTasks();
    },
    onError: (err) => {
      addLog(`Stream notice for task ${activeTaskId}: ${err.message}`, 'warn');
    },
  });

  // Launch a new background task
  const handleLaunchTask = async () => {
    setIsLaunching(true);
    const idempotencyKey = `job_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    addLog(`Submitting new task with Idempotency Key: ${idempotencyKey.substring(0, 12)}...`, 'info');

    try {
      const data = await submitTask(selectedWorkload, idempotencyKey);
      const newTaskId = data.taskId;

      setActiveTaskId(newTaskId);
      setTaskData({
        taskId: newTaskId,
        status: 'PENDING',
        progress: 0,
        result: null,
      });

      if (data.isDuplicate) {
        addLog(`🔁 Idempotent Replay: Task ${newTaskId} was already queued. Returned cached ticket!`, 'warn');
      } else {
        addLog(`Ticket issued: ${newTaskId} (Dispatched to BullMQ Redis Queue)`, 'success');
      }
    } catch (err) {
      addLog(`Failed to submit task: ${err.message}`, 'error');
      alert(`Error submitting task: ${err.message}. Is your backend server running on port 5000?`);
    } finally {
      setIsLaunching(false);
    }
  };

  // Retry a failed task
  const handleRetryTask = async (taskIdToRetry) => {
    addLog(`Initiating manual retry for Task: ${taskIdToRetry}...`, 'warn');
    try {
      await retryTask(taskIdToRetry);
      addLog(`Task ${taskIdToRetry} reset to PENDING and re-queued into BullMQ!`, 'success');

      setActiveTaskId(taskIdToRetry);
      setTaskData({
        taskId: taskIdToRetry,
        status: 'PENDING',
        progress: 0,
        result: null,
      });

      refreshFailedTasks();
    } catch (err) {
      addLog(`Failed to retry task: ${err.message}`, 'error');
    }
  };

  // Download real execution report PDF from backend API
  const handleDownloadResult = () => {
    if (!taskData) return;

    const downloadUrl = `${import.meta.env.VITE_API_BASE || 'http://localhost:5000'}/tasks/${taskData.taskId}/download`;
    
    // Create invisible anchor to trigger browser native download
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.setAttribute('download', `Task_Report_${taskData.taskId.slice(-6)}.pdf`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    addLog(`Downloading official PDF report for Task: ${taskData.taskId.slice(-6)}...`, 'success');
  };

  return (
    <div className="app-container">
      <Header />

      <ClusterHealth
        failedTasksCount={failedTasks.length}
        isTaskActive={taskData?.status === 'PROCESSING'}
      />

      <main className="dashboard-grid">
        <WorkloadSelector
          selectedWorkload={selectedWorkload}
          onSelectWorkload={setSelectedWorkload}
          onLaunch={handleLaunchTask}
          isLaunching={isLaunching}
        />

        <TaskMonitor
          taskData={taskData}
          onRetry={handleRetryTask}
          onDownload={handleDownloadResult}
        />
      </main>

      <section className="secondary-grid">
        <DeadLetterQueue
          failedTasks={failedTasks}
          onRetry={handleRetryTask}
        />

        <EventLog logs={logs} />
      </section>
    </div>
  );
}
