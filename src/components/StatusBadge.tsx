import React from 'react';

export type BadgeTone = 'ok' | 'warn' | 'urgent' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  ok: 'bg-status-ok-bg text-status-ok border-status-ok/30',
  warn: 'bg-status-warn-bg text-status-warn border-status-warn/30',
  urgent: 'bg-status-urgent-bg text-status-urgent border-status-urgent/30',
  neutral: 'bg-primary-soft text-primary border-primary/20',
};

export function StatusBadge({
  tone,
  label,
}: {
  tone: BadgeTone;
  label: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-sm font-medium ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}
