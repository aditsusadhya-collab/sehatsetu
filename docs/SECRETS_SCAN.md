# Git History & Working Tree Secrets Scan (Step 1 Gate)

> **Privacy rule**: ZERO secret values, API keys, tokens, passwords, or real project references are printed in this document.

## 1. Tracked Files & `.gitignore` Audit
- **`git ls-files` check**: **0** `.env`, `.env.local`, `*.pem`, key, or service-account files tracked (`.env.example` only).
- **`.gitignore` coverage**: Confirmed ignores `.env`, `.env*` (except `!.env.example`), `.next/`, `.next-e2e/`, `test-results/`, `node_modules/`, `*.tsbuildinfo`, and `.vercel`.
- **Scanner availability**: `gitleaks` and `trufflehog` are not installed in this environment; ran a full-history (`git rev-list --all`, 38 commits) and working-tree regex scan covering Google (`AIza...`), OpenAI/Groq/xAI (`sk-...`/`gsk_...`/`xai-...`), JWTs (`eyJ...`), `sb_secret_...`, Telegram bot token formats, non-local DB URLs with passwords, literal `CRON_SECRET`/`DEMO_TOTP_SECRETS` assignments, and Supabase project references in docs.

## 2. Scan Findings (Commit, File, Type Only — Values Never Printed)

### A. Real Credentials / API Keys / Passwords / Tokens
- **Real LLM keys, Supabase service-role/secret keys, JWTs, DB URL passwords, `CRON_SECRET`, `DEMO_TOTP_SECRETS`, `SEED_DEFAULT_PASSWORD` values**: **0 occurrences** in the working tree or full git history.

### B. Non-Secret Pattern Matches & Doc Project-Reference Findings (Blocking Push Until Cleared)
| Scope | File | Commits | Finding Type | Assessment |
| --- | --- | --- | --- | --- |
| History only (redacted in HEAD) | `docs/DEMO_PICKER_DIAGNOSIS.md`, `docs/FINALS_STATE.md` | `655943f`, `d076272`, `767b89d` | Supabase project reference in docs | Non-secret public Supabase hostname written during Step 1 diagnosis; redacted from working tree in handoff prep while keeping git history untouched. |
| Working tree + history | `tests/contracts-and-security.test.ts` | `0dea604`, `333c567`, `067d11a`, `037251f`, `655943f`, `d076272`, `767b89d` | Telegram bot token pattern | Synthetic unit-test leak-check sentinel (`super-secret-telegram-sentinel`) used to verify `/api/v1/health/ready` never leaks tokens; not a real credential. |
| History only (redacted in `4a7f9b1` / `0dea604`) | `docs/AUDIT_STATE.md`, `docs/DOC_CODE_CONSISTENCY.md` | `adaee89`, `94c9d6c`, `423a706`, `c37e4ce`, `1190790`, `2e6b2a6`, `78dd06c`, `690336d`, `1b90e82`, `a062c73`, `19b945e`, `7c13578`, `4a7f85c`, `d581152`, `790fa96`, `b633470`, `4a7f9b1`, `bbb83dd`, `e591db5`, `a3396b2` | Supabase project reference in docs | Historical doc references already redacted from `HEAD`; kept in git history per `"do not rewrite history"`. |

- **Stage/Production Rate-Limit Lockout Note (`S7`)**: `checkRateLimit()` (`src/lib/rate-limit.ts`) fails closed with **HTTP 503** in `NODE_ENV=production` whenever `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN` is missing or placeholder (`GET /api/v1/health/ready` verifies readiness without secrets).

## 3. Owner Rotation & Remediation Steps (Never Rewrite Git History)

Because real secrets live only in untracked `.env.local` / Vercel (and **0** real keys/passwords were committed), no git history rewrite is needed; follow these steps before authorizing a push or sharing with the new developer:
1. **Confirm doc redaction**: Approve replacing the literal Supabase hostname in `docs/DEMO_PICKER_DIAGNOSIS.md` and `docs/FINALS_STATE.md` with `<demo-supabase-host>` (historical commits `adaee89`–`767b89d` already contain the public project ref only, not secret keys, and remain intact without rewriting history).
2. **Rotate credentials as defense-in-depth** across external dashboards and update **Vercel → Project Settings → Environment Variables** + local `.env.local`:
   - `SUPABASE_SERVICE_ROLE_KEY`: **Supabase Dashboard → Project Settings → API** (rotate service-role / secret key).
   - `DATABASE_URL`: **Supabase Dashboard → Project Settings → Database** (Reset database password if ever shared).
   - `LLM_API_KEY`: **Google AI Studio** (`aistudio.google.com`) or **OpenAI Platform** (`platform.openai.com`).
   - `CRON_SECRET`: Generate a new 32+ random hex string; update Vercel, **GitHub → Settings → Secrets and variables → Actions**, and `cron-job.org`.
   - `TELEGRAM_BOT_TOKEN`: Telegram `@BotFather` → `/revoke` on demo bot.
   - `UPSTASH_REDIS_REST_TOKEN`: **Upstash Console → Database → REST API → Reset token**.
   - `SEED_DEFAULT_PASSWORD` & `DEMO_TOTP_SECRETS`: Rotate `SEED_DEFAULT_PASSWORD`, re-run `npm run seed:demo -- --confirm-demo-db`, and update `DEMO_TOTP_SECRETS` on Vercel + `.env.local`.
