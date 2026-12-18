# Sehat Safe — Demo Day Runbook (20 Dec 2026)

All demo patient, clinician, and pharmacy records are strictly **fictional**. Follow this runbook in order on the evening of 19 Dec and the morning of 20 Dec.

> [!CAUTION]
> **HARD RULE**: Set `DEMO_MODE=false` right away after the finale ends. **NEVER enable `DEMO_MODE=true` on a database that holds real patient data.**

## 1. Vercel & Server Environment Variables Checklist

Configure these variables in Vercel **Project Settings → Environment Variables** (and `.env.local` if running locally):

| Variable | Demo-Day Value | Notes |
| --- | --- | --- |
| `DEMO_MODE` | `true` (demo only) | Enables one-click picker on `/login` and `"Try the demo"` on `/`. **Reset to `false` right after finale.** |
| `SEED_DEFAULT_PASSWORD` | Strong demo password | Server-only. Never sent to browser; used by `seed:demo` and `/api/v1/auth/demo-login`. |
| `DEMO_TOTP_SECRETS` | JSON printed once by `seed:demo` | Server-only JSON map (`{"admin-demo":"...","doctor-a":"...","doctor-b":"...","doctor-c":"..."}`) for real server-side AAL2 TOTP challenge verification. |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Project credentials | Never expose service-role key to client. |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Upstash production Redis | **Critical**: production rate limiting fails closed (`503`) if missing, blocking logins and `/api/v1/auth/demo-login`. |
| `LLM_PROVIDER` / `LLM_MODEL` / `LLM_API_KEY` | `gemini` / `gemini-2.0-flash` / key | Use `gemini` so both PDF and image OCR work (`supportsPdf=true`). |
| `NOTIFY_PROVIDER` | `telegram` | Reliable demo-day delivery (`SMS is pending DLT registration`). |
| `TELEGRAM_BOT_TOKEN` | BotFather token | Paired with `DEMO_NOTIFY_RECIPIENTS` chat IDs. |
| `DEMO_NOTIFY_RECIPIENTS` | JSON map `{"doctor":"...","health_worker":"..."}` | Map to the demo phone(s) that will buzz on stage. |
| `ALERT_ESCALATION_MINUTES` | `15` (or `2` for rehearsal) | Controls both outbox `run_after` and UI `"15 min target"` badge. |
| `CRON_SECRET` & `APP_URL` | Strong secret + live `https://...` origin | Used by `cron-job.org` (`*/1` to `*/5` min) & `.github/workflows/outbox-cron.yml`. |

Confirm server readiness without printing any secret:
```powershell
curl.exe -s https://YOUR_APP_URL/api/v1/health/ready
```
Expect `db: "ok"`, `redis: "ok"`, `rateLimit: { configured: true }`, and `notifications: { configured: true, provider: "telegram" }`.

## 2. Reseed Command & Schedule (15-Day Cycle Dates Are Relative to Today)

Because the 15-day check-in streak, batch expiry windows, and appointments calculate relative to run time:
1. Run `npm run seed:demo -- --confirm-demo-db` the **night before (19 Dec)**.
2. Run `npm run seed:demo -- --confirm-demo-db` again the **morning of 20 Dec** (prints the Supabase target host before modifying only demo records, preserves any non-demo data, and generates relative dates).
3. Run `npm run demo:check` to verify the live DB host, `DEMO_MODE`, role counts (`1` admin, `3` doctors, `2` health workers, `2` pharmacists, `5` patients), and stable codes (`DR-GM-001`, `SS-KSP-0003`, etc.).
4. If `seed:demo` prints a rotated `DEMO_TOTP_SECRETS` JSON line, paste it into `.env.local` and Vercel **before** clicking Doctor or Admin on stage.
5. Verify the Telegram test notification works on the stage phone:
   ```powershell
   npm run notify:test
   ```
6. Verify the exact prescription file planned for live OCR using the smoke script:
   ```powershell
   npm run ocr:smoke -- tests/fixtures/fictional-rx.pdf
   ```

## 3. Seeded Demo Accounts & One-Click Switching

See [docs/DEMO_ACCOUNTS.md](DEMO_ACCOUNTS.md) for the full 13-account roster (`@sehatsafe.example` only).
- While `DEMO_MODE=true`, pages show a `"DEMO MODE: one-click login is enabled"` banner, portals show a `"Switch demo user"` link, and `/login` + `/` let the presenter click any role card without typing passwords or OTP codes on stage.
- MFA stays strictly enforced (`aal2`) for doctors and admin via real server-side TOTP challenge/verify against enrolled Supabase TOTP factors. Keep two phones enrolled for backup manual login too.

## 4. Browser Profiles, Zoom & Warm-Up (T-15 Minutes)

1. Open separate browser profiles (or use `"Switch demo user"` between roles):
   - Profile 1: Landing (`/`) + **Meena Devi (`SS-RMP-0001`)** (`/patient`)
   - Profile 2: **Savita — Rampur sector** (`/health-worker/alerts`)
   - Profile 3: **Dr. Anil Verma (General Medicine)** (`/doctor/queue`, `/doctor/alerts`)
   - Profile 4: **Rampur Pharmacist** (`/pharmacy`)
2. Set browser zoom to **110–125%** so dense medical labels stay crisp on the projector.
3. **5 minutes before stage time**, open every role once (`GET` warm-up) so serverless cold starts are gone.
4. Keep Telegram Desktop or phone notifications visible for the urgent-alert step, plus a **90-second pre-recorded backup video** ready locally in case venue Wi-Fi drops.

## 5. Spotlight Patient: Adreesha Das (`SS-KSP-0003`, Kishanpur)

- **Who she is**: Fictional patient in Sector 1 — Kishanpur (`adreesha.patient@sehatsafe.example`), linked to **Dr. Anil Verma** (`doctor-a`, General Medicine) and health worker **Savita**, with a per-patient systolic low-BP override (`watch <= 90`, `urgent <= 80` mmHg — *demo values, pending clinician review*) and a consent-gated Psychiatry referral.
- **Screens to show**:
  1. **BP Trend**: Sign in as `doctor-a` (`Dr. Anil Verma`) → open [Patient Record](http://localhost:3000/doctor/patients/20000000-0000-4000-8000-000000000103) (`/doctor/patients/20000000-0000-4000-8000-000000000103`) to show the 15-day downward BP trend (`98/62` → `88/56` → `80/52` mmHg) and encounter note.
  2. **Low-BP Urgent Alert**: Open `/doctor/alerts` (`/doctor/queue`) showing the active urgent `80/52 mmHg` low-BP alert triggered by her doctor's override.
  3. **Psychiatry Referral**: Open `/doctor/referrals` (or `/health-worker/referrals`) showing the `booked` referral to `District Mental Health Clinic (demo)` (*"Low mood, poor sleep, needs specialist assessment"*).
