'use client';

import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useMotionSettings } from '@/components/motion/MotionProvider';

const LazyCountUp = lazy(() => import('@/components/motion/CountUp'));
const LazyScrollVelocity = lazy(() => import('@/components/motion/ScrollVelocity'));

export function getStatStartValue(target: number): number {
  return Math.max(1, Math.floor(target * 0.9));
}

export function MotionHeroHeading({ text, className }: { text: string; className?: string }) {
  return <h1 className={className}>{text}</h1>;
}

export function MotionStatNumber({
  value,
  suffix = '',
  className = 'font-mono font-semibold tabular-nums',
}: {
  value: number;
  suffix?: string;
  className?: string;
}) {
  const { disableMotion } = useMotionSettings();
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const staticValue = (
    <span>
      {value}
      {suffix}
    </span>
  );

  if (!hydrated || disableMotion) {
    return <span className={className}>{staticValue}</span>;
  }

  return (
    <span className={className}>
      <Suspense fallback={staticValue}>
        <LazyCountUp
          to={value}
          from={getStatStartValue(value)}
          duration={0.35}
          suffix={suffix}
          trigger="load"
        />
      </Suspense>
    </span>
  );
}

export function NoticeTicker({ notices }: { notices: string[] }) {
  const { disableMotion } = useMotionSettings();
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (notices.length === 0) return null;

  const staticBar = (
    <div
      aria-label="Clinic notices"
      className="rounded border border-border bg-info-bg px-4 py-2 text-sm text-info"
    >
      {notices.join(' · ')}
    </div>
  );

  if (!hydrated || disableMotion) {
    return staticBar;
  }

  return (
    <div
      aria-label="Clinic notices"
      className="overflow-hidden rounded border border-border bg-info-bg py-1.5 text-sm text-info"
    >
      <Suspense fallback={<div className="px-4 py-0.5">{notices.join(' · ')}</div>}>
        <LazyScrollVelocity
          texts={[notices.join('  •  ')]}
          velocity={22}
          numCopies={3}
          className="text-sm font-medium text-info"
          pauseOnHover
          fadeEdges={false}
        />
      </Suspense>
    </div>
  );
}
