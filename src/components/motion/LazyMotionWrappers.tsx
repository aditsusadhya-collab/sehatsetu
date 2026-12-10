'use client';

import React, { Suspense, lazy } from 'react';
import { useMotionSettings } from '@/components/motion/MotionProvider';

const LazyBlurText = lazy(() => import('@/components/motion/BlurText'));
const LazyCountUp = lazy(() => import('@/components/motion/CountUp'));
const LazyScrollVelocity = lazy(() => import('@/components/motion/ScrollVelocity'));

export function MotionHeroHeading({ text, className }: { text: string; className?: string }) {
  const { disableMotion } = useMotionSettings();

  if (disableMotion) {
    return <h1 className={className}>{text}</h1>;
  }

  return (
    <h1 className={className}>
      <Suspense fallback={<span>{text}</span>}>
        <LazyBlurText
          text={text}
          delay={30}
          stepDuration={0.22}
          animateBy="words"
          direction="bottom"
          blur={4}
          distance={8}
          trigger="load"
        />
      </Suspense>
    </h1>
  );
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
  const fallback = (
    <span>
      {value}
      {suffix}
    </span>
  );

  if (disableMotion) {
    return <span className={className}>{fallback}</span>;
  }

  return (
    <span className={className}>
      <Suspense fallback={fallback}>
        <LazyCountUp to={value} from={0} duration={0.4} suffix={suffix} trigger="view" />
      </Suspense>
    </span>
  );
}

export function NoticeTicker({ notices }: { notices: string[] }) {
  const { disableMotion } = useMotionSettings();

  if (notices.length === 0) return null;

  const staticBar = (
    <div
      aria-label="Clinic notices"
      className="rounded border border-border bg-info-bg px-4 py-2 text-sm text-info"
    >
      {notices.join(' · ')}
    </div>
  );

  if (disableMotion) {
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
