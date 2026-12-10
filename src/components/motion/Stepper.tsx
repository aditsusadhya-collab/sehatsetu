'use client';

import React from 'react';
import { motion } from 'motion/react';
import { Icon } from '@/components/Icon';
import { useMotionSettings } from '@/components/motion/MotionProvider';

export interface StepItem {
  key: string;
  label: string;
}

export function Stepper({
  steps,
  currentKey,
  terminalStatus,
  ariaLabel = 'Progress stages',
}: {
  steps: readonly StepItem[];
  currentKey: string;
  terminalStatus?: 'missed' | 'cancelled' | null;
  ariaLabel?: string;
}) {
  const { disableMotion } = useMotionSettings();
  const activeIdx = Math.max(
    0,
    steps.findIndex((s) => s.key === currentKey)
  );
  const progressPct = steps.length > 1 ? Math.round((activeIdx / (steps.length - 1)) * 100) : 100;

  return (
    <div aria-label={ariaLabel} className="space-y-2 py-2">
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-border">
        <motion.div
          initial={disableMotion ? false : { width: 0 }}
          animate={{ width: `${terminalStatus ? 100 : progressPct}%` }}
          transition={{ duration: disableMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
          className={`h-full ${
            terminalStatus ? 'bg-status-urgent' : 'bg-primary'
          }`}
        />
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-between">
        {steps.map((step, idx) => {
          const isComplete = !terminalStatus && idx < activeIdx;
          const isCurrent = !terminalStatus && idx === activeIdx;
          return (
            <li
              key={step.key}
              className={`flex items-center gap-1.5 text-xs ${
                isCurrent
                  ? 'font-semibold text-primary-dark'
                  : isComplete
                  ? 'font-medium text-status-ok'
                  : 'text-muted'
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-mono tabular-nums ${
                  isComplete
                    ? 'border-status-ok bg-status-ok text-white'
                    : isCurrent
                    ? 'border-primary bg-primary text-white'
                    : 'border-border-strong bg-surface text-muted'
                }`}
              >
                {isComplete ? <Icon name="ok" size={12} weight="bold" /> : idx + 1}
              </span>
              <span>{step.label}</span>
            </li>
          );
        })}
        {terminalStatus && (
          <li className="flex items-center gap-1 text-xs font-semibold text-status-urgent">
            <Icon name="urgent" size={14} weight="bold" />
            <span className="capitalize">{terminalStatus}</span>
          </li>
        )}
      </ol>
    </div>
  );
}
