import { useEffect, useRef, useState } from 'react';
import { getEventStreamUrl, getTaskStatus } from '../services/api';

/**
 * High-performance React Hook combining Server-Sent Events (SSE)
 * with graceful HTTP polling fallback.
 */
export function useTaskStream({
  activeTaskId,
  onUpdate,
  onComplete,
  onFail,
  onError,
}) {
  const [isSseConnected, setIsSseConnected] = useState(false);
  const eventSourceRef = useRef(null);
  const fallbackPollTimerRef = useRef(null);

  useEffect(() => {
    if (!activeTaskId) return;

    let isCompleted = false;

    // 1. Initialize Server-Sent Events (SSE)
    const sseUrl = getEventStreamUrl();
    const es = new EventSource(sseUrl);
    eventSourceRef.current = es;

    es.onopen = () => {
      setIsSseConnected(true);
      // Clear fallback poll if SSE connected successfully
      if (fallbackPollTimerRef.current) {
        clearInterval(fallbackPollTimerRef.current);
        fallbackPollTimerRef.current = null;
      }
    };

    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);

        // Filter updates specifically for our active task
        if (payload.taskId && payload.taskId.toString() === activeTaskId.toString()) {
          onUpdate?.(payload);

          if (payload.status === 'COMPLETED') {
            isCompleted = true;
            onComplete?.(payload);
            es.close();
          } else if (payload.status === 'FAILED') {
            isCompleted = true;
            onFail?.(payload);
            es.close();
          }
        }
      } catch (err) {
        console.warn('Malformed SSE data packet:', err);
      }
    };

    es.onerror = (err) => {
      console.warn('SSE disconnected or failed. Falling back to HTTP polling...', err);
      setIsSseConnected(false);
      es.close();

      // Graceful fallback to short polling if SSE fails
      if (!isCompleted && !fallbackPollTimerRef.current) {
        fallbackPollTimerRef.current = setInterval(async () => {
          try {
            const data = await getTaskStatus(activeTaskId);
            onUpdate?.(data);
            if (data.status === 'COMPLETED') {
              clearInterval(fallbackPollTimerRef.current);
              onComplete?.(data);
            } else if (data.status === 'FAILED') {
              clearInterval(fallbackPollTimerRef.current);
              onFail?.(data);
            }
          } catch (pollErr) {
            onError?.(pollErr);
          }
        }, 1500);
      }
    };

    // Cleanup on unmount or activeTaskId change
    return () => {
      es.close();
      if (fallbackPollTimerRef.current) {
        clearInterval(fallbackPollTimerRef.current);
      }
    };
  }, [activeTaskId]);

  return { isSseConnected };
}
