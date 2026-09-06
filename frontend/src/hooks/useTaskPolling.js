import { useEffect, useRef } from 'react';
import { getTaskStatus } from '../services/api';

/**
 * Custom React Hook that handles interval polling for an active task.
 * Automatically clears intervals on unmount or when task finishes/fails.
 */
export function useTaskPolling({ activeTaskId, onUpdate, onComplete, onFail, onError, interval = 1200 }) {
  const timerRef = useRef(null);

  useEffect(() => {
    if (!activeTaskId) {
      clearInterval(timerRef.current);
      return;
    }

    const poll = async () => {
      try {
        const data = await getTaskStatus(activeTaskId);
        onUpdate?.(data);

        if (data.status === 'COMPLETED') {
          clearInterval(timerRef.current);
          onComplete?.(data);
        } else if (data.status === 'FAILED') {
          clearInterval(timerRef.current);
          onFail?.(data);
        }
      } catch (err) {
        onError?.(err);
        clearInterval(timerRef.current);
      }
    };

    // Initial immediate check followed by interval
    poll();
    timerRef.current = setInterval(poll, interval);

    return () => clearInterval(timerRef.current);
  }, [activeTaskId]);
}
