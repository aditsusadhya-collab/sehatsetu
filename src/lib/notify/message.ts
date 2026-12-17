import type { AlertNotifyEvent, NotifyRecipientRole } from './types';

export interface AlertVitalSnapshot {
  type: string;
  systolic: number | null;
  diastolic: number | null;
  value: number | null;
  unit: string;
}

export interface FormatAlertMessageParams {
  event: AlertNotifyEvent;
  alertId: string;
  patientId: string;
  villageName: string;
  readingWithUnit: string;
  occurredAt: string | Date;
  escalatedAfterMinutes?: number;
  recipientRole: NotifyRecipientRole;
  appUrl?: string;
}

export function formatPatientShortCode(patientId: string): string {
  return `PT-${patientId.slice(0, 8)}`;
}

export function formatIstHhMm(dateInput: string | Date = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(safeDate);
  return formatted.replace(/^24:/, '00:');
}

export function deriveReadingWithUnit(
  vital: AlertVitalSnapshot | null,
  alertReason: string | null
): string {
  if (vital) {
    if (vital.type === 'bp') {
      return `BP ${vital.systolic ?? '-'}/${vital.diastolic ?? '-'} ${vital.unit}`;
    }
    if (vital.type === 'blood_glucose') {
      return `Glucose ${vital.value ?? '-'} ${vital.unit}`;
    }
    return `${vital.type} ${vital.value ?? '-'} ${vital.unit}`;
  }

  const reason = (alertReason ?? '').trim();
  const bpMatch = reason.match(/^Urgent blood pressure reading:\s*(.+)$/i);
  if (bpMatch?.[1]) {
    return `BP ${bpMatch[1].trim()}`;
  }
  const glucoseMatch = reason.match(/^Urgent blood glucose reading:\s*(.+)$/i);
  if (glucoseMatch?.[1]) {
    return `Glucose ${glucoseMatch[1].trim()}`;
  }
  const symptomMatch = reason.match(/^Urgent check-in symptoms reported:\s*(.+)$/i);
  if (symptomMatch?.[1]) {
    return `Symptoms: ${symptomMatch[1].trim()}`;
  }

  return reason || 'Urgent clinical alert';
}

export function formatAlertNotificationText(params: FormatAlertMessageParams): string {
  const portalSegment = params.recipientRole === 'health_worker' ? 'health-worker' : 'doctor';
  const baseUrl = (params.appUrl ?? process.env.APP_URL ?? 'http://localhost:3000').replace(
    /\/+$/,
    ''
  );
  const alertUrl = `${baseUrl}/${portalSegment}/alerts?alert=${encodeURIComponent(params.alertId)}`;
  const timeIst = `${formatIstHhMm(params.occurredAt)} IST`;
  const shortCode = formatPatientShortCode(params.patientId);
  const village = params.villageName.trim() || 'Village';

  const prefix =
    params.event === 'escalated'
      ? `ESCALATED: not acknowledged after ${Math.max(1, Math.round(params.escalatedAfterMinutes ?? 15))} min`
      : 'URGENT';

  return `${prefix} · Patient ${shortCode} · ${village} · ${params.readingWithUnit} · ${timeIst} · ${alertUrl}`;
}
