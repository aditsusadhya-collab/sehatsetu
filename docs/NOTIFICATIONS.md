# Sehat Safe — Urgent Alert Notifications

SMS is pending DLT registration. Until DLT sender IDs and templates are approved in India, urgent clinical alerts in **Sehat Safe** deliver to health workers and doctors over a **Telegram Bot** (`NOTIFY_PROVIDER=telegram`), with optional support for WhatsApp Cloud API (`NOTIFY_PROVIDER=whatsapp_cloud`) and a redacted test stub (`NOTIFY_PROVIDER=stub`).

## 1. Create a Telegram Bot via BotFather

1. Open Telegram and start a chat with `@BotFather`.
2. Send `/newbot` and follow the prompts to set a display name (for example, `Sehat Safe Alerts`) and a bot username ending in `bot` (for example, `sehat_safe_demo_bot`).
3. Copy the HTTP API token BotFather returns and store it in `TELEGRAM_BOT_TOKEN` inside `.env.local` (or your deployment environment variables). Never commit this token to git.

## 2. Get Your Telegram Chat ID

1. Open your new bot in Telegram and tap **Start** (or send `/start`). Bots cannot initiate chats until the recipient sends `/start` first.
2. Open this URL in your browser or terminal (replacing `<TELEGRAM_BOT_TOKEN>` locally):
   `https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getUpdates`
3. Find the `"chat": { "id": ... }` number in the JSON response (for personal chats it is a positive integer; for group chats it is negative).
4. Map recipients in `DEMO_NOTIFY_RECIPIENTS` as JSON keyed by user ID or role:
   ```json
   {"doctor":"<chat_id>","health_worker":"<chat_id>"}
   ```

## 3. Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `NOTIFY_PROVIDER` | Recommended in production | `telegram`, `whatsapp_cloud`, or `stub` (default in tests). If unset in production, startup logs one warning and urgent alerts show `Not delivered`. |
| `TELEGRAM_BOT_TOKEN` | When `NOTIFY_PROVIDER=telegram` | Bot token from `@BotFather`. Never log or commit. |
| `DEMO_NOTIFY_RECIPIENTS` | When delivering alerts in demo | JSON object mapping `core.users.id` or role (`doctor`, `health_worker`) to Telegram chat ID or WhatsApp recipient ID. Specific user ID takes precedence over role. |
| `WHATSAPP_ACCESS_TOKEN` | When `NOTIFY_PROVIDER=whatsapp_cloud` | Meta Cloud API bearer token. |
| `WHATSAPP_PHONE_NUMBER_ID` | When `NOTIFY_PROVIDER=whatsapp_cloud` | Meta Cloud API sender phone number ID. |
| `APP_URL` | Yes | Base URL used in deep links (`<APP_URL>/<role portal>/alerts?alert=<id>`). |

## 4. Payload Privacy & Reliability

- Notification messages contain **no patient name, no phone number, and no diagnosis**:
  - Created: `URGENT · Patient PT-<short code> · <village> · <reading with unit> · <time IST> · <APP_URL>/<role portal>/alerts?alert=<id>`
  - Escalated: `ESCALATED: not acknowledged after <N> min · Patient PT-<short code> · <village> · <reading with unit> · <time IST> · <APP_URL>/<role portal>/alerts?alert=<id>`
- Alerts dispatch through `ops.outbox` (`alert.notify` on creation, and a second `alert.notify` job if unacknowledged at escalation) with 5s provider timeouts and exponential retry/backoff. Notification failure never blocks or rolls back the clinical alert.
- Delivery outcome (`sent` / `failed`), channel, and timestamp are recorded in `ops.audit_log` without tokens or chat IDs.

## 5. Verify Locally

Set `NOTIFY_PROVIDER`, `TELEGRAM_BOT_TOKEN`, and `DEMO_NOTIFY_RECIPIENTS` in `.env.local`, then run:

```bash
npm run notify:test
```
