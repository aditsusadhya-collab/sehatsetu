import type { NotifyProvider, NotifySendInput, NotifySendResult } from './types';

export class StubNotifyProvider implements NotifyProvider {
  readonly channel = 'stub' as const;

  async send(input: NotifySendInput): Promise<NotifySendResult> {
    const sentAt = new Date().toISOString();
    console.info(
      JSON.stringify({
        ts: sentAt,
        level: 'info',
        code: 'NOTIFY_STUB_SENT',
        channel: this.channel,
        alertId: input.alertId,
        event: input.event,
        recipientRole: input.recipient.role,
        target: '[redacted]',
      })
    );
    return {
      ok: true,
      channel: this.channel,
      externalId: `stub-${input.alertId}-${input.event}`,
      sentAt,
    };
  }
}
