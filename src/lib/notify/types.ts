export type NotifyChannel = 'telegram' | 'whatsapp_cloud' | 'stub';

export type AlertNotifyEvent = 'created' | 'escalated';

export type NotifyRecipientRole = 'health_worker' | 'doctor';

export interface NotifyRecipient {
  userId: string;
  role: NotifyRecipientRole;
  targetId: string;
}

export interface NotifySendInput {
  alertId: string;
  event: AlertNotifyEvent;
  text: string;
  recipient: NotifyRecipient;
}

export interface NotifySendResult {
  ok: boolean;
  channel: NotifyChannel;
  externalId?: string;
  error?: string;
  sentAt: string;
}

export interface NotifyProvider {
  readonly channel: NotifyChannel;
  send(input: NotifySendInput): Promise<NotifySendResult>;
}
