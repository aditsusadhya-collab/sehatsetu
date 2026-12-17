import type { NotifyProvider, NotifySendInput, NotifySendResult } from './types';

const WHATSAPP_TIMEOUT_MS = 5000;

export class WhatsAppCloudNotifyProvider implements NotifyProvider {
  readonly channel = 'whatsapp_cloud' as const;
  private readonly accessToken: string;
  private readonly phoneNumberId: string;
  private readonly apiVersion: string;

  constructor(options?: {
    accessToken?: string;
    phoneNumberId?: string;
    apiVersion?: string;
  }) {
    this.accessToken = (options?.accessToken ?? process.env.WHATSAPP_ACCESS_TOKEN ?? '').trim();
    this.phoneNumberId = (
      options?.phoneNumberId ??
      process.env.WHATSAPP_PHONE_NUMBER_ID ??
      ''
    ).trim();
    this.apiVersion = (options?.apiVersion ?? process.env.WHATSAPP_API_VERSION ?? 'v21.0').trim();
  }

  async send(input: NotifySendInput): Promise<NotifySendResult> {
    const sentAt = new Date().toISOString();
    if (
      !this.accessToken ||
      !this.phoneNumberId ||
      this.accessToken.includes('your-whatsapp-access-token') ||
      this.phoneNumberId.includes('your-whatsapp-phone-number-id')
    ) {
      return {
        ok: false,
        channel: this.channel,
        error: 'WhatsApp Cloud credentials not configured',
        sentAt,
      };
    }

    if (!input.recipient.targetId) {
      return {
        ok: false,
        channel: this.channel,
        error: 'Missing recipient phone target',
        sentAt,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WHATSAPP_TIMEOUT_MS);

    try {
      const res = await fetch(
        `https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: input.recipient.targetId,
            type: 'text',
            text: { body: input.text },
          }),
          signal: controller.signal,
        }
      );

      let parsed: { messages?: Array<{ id?: string }> } | null = null;
      try {
        parsed = (await res.json()) as { messages?: Array<{ id?: string }> };
      } catch {
        parsed = null;
      }

      if (!res.ok) {
        return {
          ok: false,
          channel: this.channel,
          error: `WhatsApp Cloud API HTTP ${res.status}`,
          sentAt,
        };
      }

      return {
        ok: true,
        channel: this.channel,
        externalId: parsed?.messages?.[0]?.id,
        sentAt,
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        channel: this.channel,
        error: isAbort ? 'WhatsApp Cloud API timed out (5s)' : 'WhatsApp Cloud API failed',
        sentAt,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
