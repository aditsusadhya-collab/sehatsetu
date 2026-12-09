'use client';

import React from 'react';
import {
  Ambulance,
  ArrowRight,
  ArrowsLeftRight,
  CalendarBlank,
  CheckCircle,
  ClipboardText,
  FileArrowUp,
  Heartbeat,
  Hospital,
  Info,
  MapPin,
  Pill,
  QrCode,
  ShieldCheck,
  Siren,
  Stethoscope,
  Translate,
  Truck,
  UserCheck,
  Warning,
} from '@phosphor-icons/react';

export type IconName =
  | 'stethoscope'
  | 'pill'
  | 'ambulance'
  | 'clipboard'
  | 'hospital'
  | 'referrals'
  | 'calendar'
  | 'qr'
  | 'truck'
  | 'ok'
  | 'warn'
  | 'urgent'
  | 'info'
  | 'translate'
  | 'user'
  | 'arrowRight'
  | 'upload'
  | 'vitals'
  | 'shield'
  | 'pin';

const ICONS: Record<IconName, React.ComponentType<{ size?: number; weight?: 'regular' | 'bold' | 'fill'; className?: string }>> = {
  stethoscope: Stethoscope,
  pill: Pill,
  ambulance: Ambulance,
  clipboard: ClipboardText,
  hospital: Hospital,
  referrals: ArrowsLeftRight,
  calendar: CalendarBlank,
  qr: QrCode,
  truck: Truck,
  ok: CheckCircle,
  warn: Warning,
  urgent: Siren,
  info: Info,
  translate: Translate,
  user: UserCheck,
  arrowRight: ArrowRight,
  upload: FileArrowUp,
  vitals: Heartbeat,
  shield: ShieldCheck,
  pin: MapPin,
};

export function Icon({
  name,
  size = 18,
  weight = 'regular',
  label,
  className,
}: {
  name: IconName;
  size?: number;
  weight?: 'regular' | 'bold' | 'fill';
  label?: string;
  className?: string;
}) {
  const Component = ICONS[name];
  if (label) {
    return (
      <span role="img" aria-label={label} className="inline-flex shrink-0 items-center">
        <Component size={size} weight={weight} className={className} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center">
      <Component size={size} weight={weight} className={className} />
    </span>
  );
}
