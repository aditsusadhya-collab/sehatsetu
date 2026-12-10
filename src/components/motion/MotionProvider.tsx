'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { MotionConfig, useReducedMotion } from 'motion/react';
import { BRAND } from '@/lib/brand';

interface MotionSettingsContextValue {
  lowData: boolean;
  prefersReducedMotion: boolean;
  disableMotion: boolean;
  toggleLowData: () => void;
}

const MotionSettingsContext = createContext<MotionSettingsContextValue>({
  lowData: false,
  prefersReducedMotion: false,
  disableMotion: false,
  toggleLowData: () => undefined,
});

const STORAGE_KEY = BRAND.lowDataStorageKey;

export function MotionProvider({ children }: { children: React.ReactNode }) {
  const prefersReduced = Boolean(useReducedMotion());
  const [lowData, setLowData] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active || typeof window === 'undefined') return;
      try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored === '1') {
          setLowData(true);
        } else if (stored === null) {
          const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
          if (nav.connection?.saveData) {
            setLowData(true);
          }
        }
      } catch {
        // Ignore storage restrictions
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleLowData = useCallback(() => {
    setLowData((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const disableMotion = lowData || prefersReduced;

  return (
    <MotionSettingsContext.Provider
      value={{
        lowData,
        prefersReducedMotion: prefersReduced,
        disableMotion,
        toggleLowData,
      }}
    >
      <MotionConfig reducedMotion={lowData ? 'always' : 'user'}>
        {children}
      </MotionConfig>
    </MotionSettingsContext.Provider>
  );
}

export function useMotionSettings() {
  return useContext(MotionSettingsContext);
}
