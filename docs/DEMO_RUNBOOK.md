# Sehat Safe — Demo Day Runbook (20 Dec 2026)

All demo patient, clinician, and pharmacy records are strictly **fictional**. Follow this runbook in order on the evening of 19 Dec and the morning of 20 Dec.

## 1. Environment Variables Checklist

Verify these variables in Vercel **Project Settings → Environment Variables** (and `.env.local` if testing locally):

| Variable | Demo-Day Value | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Project credentials | Never expose service-role key to client |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Upstash production Redis | **Critical**: production rate limiting fails closed (`503`) if missing, blocking logins |
| `LLM_PROVIDER` / `LLM_MODEL` / `LLM_API_KEY` | `gemini` / `gemini-2.0-flash` / key | Use `gemini` so both PDF and image OCR work (`supportsPdf=true`) |
| `NOTIFY_PROVIDER` | `telegram` | Reliable demo-day delivery (`SMS is pending DLT registration`) |
| `TELEGRAM_BOT_TOKEN` | BotFather token | Paired with `DEMO_NOTIFY_RECIPIENTS` chat IDs |
| `DEMO_NOTIFY_RECIPIENTS` | JSON map `{"doctor":"...","health_worker":"..."}` | Map to the demo phone(s) that will buzz on stage |
| `ALERT_ESCALATION_MINUTES` | `15` (or `2` for live escalation rehearsal) | Controls both outbox `run_after` and UI `"15 min target"` badge |
| `CRON_SECRET` & `APP_URL` | Strong secret + live `https://...` origin | Used by `cron-job.org` (`*/1` to `*/5` min) & `.github/workflows/outbox-cron.yml` |
| `DEMO_MODE` | `true` (only during live judged demo) | Enables landing `"Try the demo"` panel for Patient, Health Worker & Pharmacy only; reset to `false` after demo |

Confirm configuration without printing any secret:
```powershell
curl.exe -s https://YOUR_APP_URL/api/v1/health/ready
```
Expect `db: "ok"`, `redis: "ok"`, `rateLimit: { configured: true }`, and `notifications: { configured: true, provider: "telegram" }`.

## 2. Seed Schedule (15-Day Cycle Dates Are Relative to Today)

Because the 15-day check-in streak, batch expiry windows, and due appointments calculate relative to seed time:
1. Run `npm run seed` the **night before (19 Dec)**.
2. Run `npm run seed` again the **morning of 20 Dec** (at least 1 hour before presentation).
3. Verify the Telegram test notification works on the stage phone:
   ```powershell
   npm run notify:test
   ```
4. Verify the exact prescription file planned for live OCR using the smoke script:
   ```powershell
   npm run ocr:smoke -- tests/fixtures/fictional-rx.pdf
   ```

## 3. Seeded Demo Accounts

Password comes from `SEED_DEFAULT_PASSWORD` / `DEMO_LOGIN_PASSWORD` on the server (never commit or show the password in slides).

| Role | Demo Email | Portal Route | Auth Method |
| --- | --- | --- | --- |
| **Doctor** | `doctor.seed@sehatsetu.example` | `/doctor` | Password + **TOTP MFA** (enrol on **2 phones** ahead of time) |
| **Health Worker** | `hw.rampur.seed@sehatsetu.example` | `/health-worker` | Standard login or `Try the demo` when `DEMO_MODE=true` |
| **Patient** | `patient.rampur.seed@sehatsetu.example` | `/patient` | Standard login or `Try the demo` when `DEMO_MODE=true` |
| **Pharmacist** | `pharmacist.seed@sehatsetu.example` | `/pharmacy` | Standard login or `Try the demo` when `DEMO_MODE=true` |
| **Admin** | `admin.seed@sehatsetu.example` | `/admin` | Password + **TOTP MFA** |

## 4. Browser Profiles, Zoom & Warm-Up (T-15 Minutes)

1. Open **4 separate browser profiles** (not tabs sharing cookies):
   - Profile 1: Landing (`/`) + **Patient** (`/patient/vitals`, `/patient/qr`)
   - Profile 2: **Health Worker** (`/health-worker/review`, `/health-worker/referrals`)
   - Profile 3: **Doctor** (`/doctor/queue`, `/doctor/alerts`, `/doctor/patients/[id]`) — already signed in + TOTP completed!
   - Profile 4: **Pharmacist** (`/pharmacy/forecasts`, `/pharmacy/expiry`)
2. Set browser zoom to **110–125%** so dense medical labels stay crisp on the projector.
3. **5 minutes before stage time**, visit every tab above once (`GET` warm-up) so serverless cold starts are gone.
4. Keep Telegram Desktop or phone notifications visible for the urgent-alert step, plus a **90-second pre-recorded backup video** ready locally in case venue Wi-Fi drops.
