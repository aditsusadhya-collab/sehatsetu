'use client';

import { useCallback, useEffect, useState } from 'react';
import { useMotionSettings } from '@/components/motion/MotionProvider';

export const LIVE_POLLING_INTERVAL_MS = 15_000;
export const LIVE_POLLING_INTERVAL_SECONDS = LIVE_POLLING_INTERVAL_MS / 1000;

export interface VisibilityPollingTarget {
  visibilityState: string;
  addEventListener: (type: 'visibilitychange', listener: () => void) => void;
  removeEventListener: (type: 'visibilitychange', listener: () => void) => void;
}

export interface VisibilityPollingOptions {
  onPoll: () => Promise<void>;
  intervalMs?: number;
  lowData?: boolean;
  targetDocument?: VisibilityPollingTarget | null;
  onSync?: (timestampLabel: string) => void;
}

export function formatUpdatedTime(date: Date = new Date()): string {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

/**
 * Starts interval polling that pauses timer calls while the document tab is hidden
 * and immediately invokes `onPoll` when the tab becomes visible again.
 */
export function startVisibilityAwarePolling({
  onPoll,
  intervalMs = LIVE_POLLING_INTERVAL_MS,
  lowData = false,
  targetDocument = typeof document !== 'undefined' ? document : null,
  onSync,
}: VisibilityPollingOptions): () => void {
  let active = true;

  if (lowData || intervalMs <= 0) {
    return () => {
      active = false;
    };
  }

  let inFlight = false;
  let intervalId: ReturnType<typeof setInterval> | null = null;

  const runPoll = () => {
    if (!active || inFlight) return;
    if (targetDocument && targetDocument.visibilityState !== 'visible') return;
    inFlight = true;
    void Promise.resolve(onPoll())
      .then(() => {
        if (active && onSync) {
          onSync(formatUpdatedTime());
        }
      })
      .finally(() => {
        inFlight = false;
      });
  };

  const stopTimer = () => {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  };

  const startTimer = () => {
    if (intervalId !== null) return;
    intervalId = setInterval(runPoll, intervalMs);
  };

  if (!targetDocument || targetDocument.visibilityState === 'visible') {
    startTimer();
  }

  const handleVisibilityChange = () => {
    if (!active || !targetDocument) return;
    if (targetDocument.visibilityState === 'visible') {
      runPoll();
      startTimer();
    } else {
      stopTimer();
    }
  };

  targetDocument?.addEventListener('visibilitychange', handleVisibilityChange);

  return () => {
    active = false;
    stopTimer();
    targetDocument?.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}

/**
 * Triggers background polling on live clinical/pharmacy feeds (paused when tab is hidden,
 * immediately refreshed on tab visibility, skipped when Low-Data Mode is active).
 */
export function useLivePolling(
  onPoll: () => Promise<void>,
  intervalMs = LIVE_POLLING_INTERVAL_MS
): { lastUpdatedLabel: string; intervalSeconds: number; markUpdated: () => void } {
  const { lowData } = useMotionSettings();
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const markUpdated = useCallback(() => {
    setLastUpdated(formatUpdatedTime());
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        setLastUpdated(formatUpdatedTime());
      }
    });

    const cleanup = startVisibilityAwarePolling({
      onPoll,
      intervalMs,
      lowData,
      onSync: (ts) => {
        if (active) setLastUpdated(ts);
      },
    });

    return () => {
      active = false;
      cleanup();
    };
  }, [onPoll, intervalMs, lowData]);

  return {
    lastUpdatedLabel: lastUpdated,
    intervalSeconds: Math.round(intervalMs / 1000),
    markUpdated,
  };
}
