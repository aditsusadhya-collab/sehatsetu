# Git History Secrets Scan & Rotation Checklist (Phase 16)

> **Privacy rule**: ZERO secret values, API keys, tokens, passwords, or real project references are printed in this document.

## 1. Repository & Git History Scan Summary
- **Method**: `gitleaks` and `trufflehog` are not installed in this environment. Scanned the full git commit history (`git rev-list --all` across all commits, excluding binary `.pdf` fixtures) and the current tracked tree using regex patterns covering Google API keys (`AIza...`), OpenAI keys (`sk-...`), JWTs (`eyJ...`), Telegram bot tokens, non-localhost Postgres connection strings with credentials, and hardcoded environment tokens.
- **Findings (full history)**:
  - **API keys / JWTs / Bot tokens / DB passwords in git**: **0 occurrences** across all commits.
  - **Supabase project reference (`S1` / prior audit doc)**: Found in `docs/AUDIT_STATE.md` (introduced during earlier audit commits `1fb383b` / `adaee89`), redacted in commit `4a7f9b1` (`T12`) and sanitized in `docs/DOC_CODE_CONSISTENCY.md` in Phase 16. `git grep` on current tracked files returns **0 matches**.
  - **Local `.env.local` & `supabase/.temp/`**: Gitignored (never committed); verified listed in `.gitignore`.
- **Stage/Production Rate-Limit Lockout Note (`S7`)**:
  - `checkRateLimit()` (`src/lib/rate-limit.ts`) fails closed with **HTTP 503** in `NODE_ENV=production` whenever `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN` is missing or placeholder. This means **`POST /api/v1/auth/login` itself fails with `503` on staging/production** until Upstash Redis env vars are configured. Check live readiness cleanly via `GET /api/v1/health/ready` (`checks.rateLimit` and `checks.notifications`, zero secrets returned).

## 2. Owner "Rotate Now" Checklist (Action Required Before Finale / Production)

You cannot automate rotation for external provider dashboards from git — rotate each credential below and update both **Vercel** (`Project Settings → Environment Variables`) and **GitHub** (`Repository Settings → Secrets and variables → Actions`):

| Credential / Secret | Env Var Name | Where to Rotate | Where to Update |
| --- | --- | --- | --- |
| **LLM API Key** (Gemini / OpenAI) | `LLM_API_KEY` | Google AI Studio (`aistudio.google.com`) or OpenAI Platform API Keys (`platform.openai.com`) | Vercel Environment Variables |
| **Supabase Service-Role Key** | `SUPABASE_SERVICE_ROLE_KEY` | Supabase Dashboard → Project Settings → API (rotate / revoke legacy service key or generate new secret key) | Vercel Environment Variables + local `.env.local` |
| **Postgres Database Password** | `DATABASE_URL` | Supabase Dashboard → Project Settings → Database → Reset database password | Local `.env.local` (if used for `seed.ts` / `rls-database.test.ts`) + Vercel (if set) |
| **Cron Worker Secret** | `CRON_SECRET` | Generate a new `>= 32`-character random string locally (e.g., `openssl rand -hex 32`) | Vercel Environment Variables **AND** GitHub Actions Secret `CRON_SECRET` **AND** `cron-job.org` header |
| **Telegram Bot Token** *(if used for live alerts)* | `TELEGRAM_BOT_TOKEN` | Telegram `@BotFather` → `/revoke` on your demo bot | Vercel Environment Variables + local `.env.local` |
| **Upstash Redis Token** *(if exposed locally)* | `UPSTASH_REDIS_REST_TOKEN` | Upstash Console → Database → REST API → Reset token | Vercel Environment Variables + local `.env.local` |
