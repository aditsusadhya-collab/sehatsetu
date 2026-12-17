import type { NotifyProvider, NotifySendInput, NotifySendResult } from './types';

const TELEGRAM_TIMEOUT_MS = 5000;

export class TelegramNotifyProvider implements NotifyProvider {
  readonly channel = 'telegram' as const;
  private readonly botToken: string;

  constructor(botToken?: string) {
    this.botToken = (botToken ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  }

  async send(input: NotifySendInput): Promise<NotifySendResult> {
    const sentAt = new Date().toISOString();
    if (!this.botToken || this.botToken.includes('your-telegram-bot-token')) {
      return {
        ok: false,
        channel: this.channel,
        error: 'TELEGRAM_BOT_TOKEN not configured',
        sentAt,
      };
    }

    if (!input.recipient.targetId) {
      return {
        ok: false,
        channel: this.channel,
        error: 'Missing recipient chat target',
        sentAt,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TELEGRAM_TIMEOUT_MS);

    try {
      const res = await fetch(`https://api.telegram.org/bot${this.botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: input.recipient.targetId,
          text: input.text,
          disable_web_page_preview: true,
        }),
        signal: controller.signal,
      });

      let parsed: { ok?: boolean; result?: { message_id?: number | string } } | null = null;
      try {
        parsed = (await res.json()) as {
          ok?: boolean;
          result?: { message_id?: number | string };
        };
      } catch {
        parsed = null;
      }

      if (!res.ok || !parsed?.ok) {
        return {
          ok: false,
          channel: this.channel,
          error: `Telegram API HTTP ${res.status}`,
          sentAt,
        };
      }

      return {
        ok: true,
        channel: this.channel,
        externalId: parsed.result?.message_id != null ? String(parsed.result.message_id) : undefined,
        sentAt,
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        channel: this.channel,
        error: isAbort ? 'Telegram API request timed out (5s)' : 'Telegram API request failed',
        sentAt,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
