import React from 'react';
import { Icon, type IconName } from '@/components/Icon';

export type BadgeTone = 'ok' | 'warn' | 'urgent' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  ok: 'bg-status-ok-bg text-status-ok border-status-ok/35',
  warn: 'bg-status-warn-bg text-status-warn border-status-warn/35',
  urgent: 'bg-status-urgent-bg text-status-urgent border-status-urgent/35',
  neutral: 'bg-info-bg text-info border-border',
};

const TONE_ICONS: Record<BadgeTone, IconName> = {
  ok: 'ok',
  warn: 'warn',
  urgent: 'urgent',
  neutral: 'info',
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
      className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-0.5 text-sm font-medium ${TONE_CLASSES[tone]}`}
    >
      <Icon name={TONE_ICONS[tone]} size={15} weight="bold" />
      <span>{label}</span>
    </span>
  );
}
