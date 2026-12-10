'use client';

import { useEffect, useState } from 'react';
import { useMotionSettings } from '@/components/motion/MotionProvider';

/**
 * Triggers real background polling on live clinical/pharmacy feeds (skipped when tab is hidden
 * or when user enabled Low-Data Mode). Returns a formatted local timestamp of the latest sync.
 */
export function useLivePolling(
  onPoll: () => Promise<void>,
  intervalMs = 15000
): { lastUpdatedLabel: string; markUpdated: () => void } {
  const { lowData } = useMotionSettings();
  const [lastUpdated, setLastUpdated] = useState<string>('');

  function markUpdated() {
    setLastUpdated(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        setLastUpdated(
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        );
      }
    });

    if (lowData || intervalMs <= 0) {
      return () => {
        active = false;
      };
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void onPoll().then(() => {
          if (active) {
            setLastUpdated(
              new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })
            );
          }
        });
      }
    }, intervalMs);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [onPoll, intervalMs, lowData]);

  return { lastUpdatedLabel: lastUpdated, markUpdated };
}
