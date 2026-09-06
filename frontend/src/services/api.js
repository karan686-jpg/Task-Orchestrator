export const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:5000';

/**
 * Dispatches a new task to the Express API Gateway / BullMQ queue.
 * Supports Idempotency-Key to prevent duplicate job creation.
 */
export async function submitTask(workloadType, idempotencyKey = null) {
  const headers = {
    'Content-Type': 'application/json',
  };

  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const response = await fetch(`${API_BASE}/tasks`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      workloadType,
      type: workloadType,
      payload: { requestedAt: new Date().toISOString() },
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `Failed to submit task (HTTP ${response.status})`);
  }

  return response.json();
}

/**
 * Retrieves real-time status and progress for an individual task.
 */
export async function getTaskStatus(taskId) {
  const response = await fetch(`${API_BASE}/tasks/${taskId}`);

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(`Task ${taskId} not found`);
    }
    throw new Error(`Failed to fetch task status (HTTP ${response.status})`);
  }

  return response.json();
}

/**
 * Fetches all failed tasks from the Dead Letter Queue (DLQ).
 */
export async function getFailedTasks() {
  const response = await fetch(`${API_BASE}/tasks/failed`);

  if (!response.ok) {
    throw new Error(`Failed to fetch DLQ tasks (HTTP ${response.status})`);
  }

  const data = await response.json();
  return data.tasks || [];
}

/**
 * Manually retries an exhausted/failed task by ID.
 */
export async function retryTask(taskId) {
  const response = await fetch(`${API_BASE}/tasks/${taskId}/retry`, {
    method: 'POST',
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `Failed to retry task ${taskId}`);
  }

  return response.json();
}

/**
 * Fetches BullMQ cluster metrics and active SSE client counts.
 */
export async function getQueueMetrics() {
  const response = await fetch(`${API_BASE}/tasks/metrics`);
  if (!response.ok) {
    throw new Error('Failed to fetch queue metrics');
  }
  return response.json();
}

/**
 * Returns the SSE stream endpoint URL
 */
export function getEventStreamUrl() {
  return `${API_BASE}/tasks/events/stream`;
}

