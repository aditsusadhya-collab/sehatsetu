# Demo Login Picker — Step 1 Diagnosis

Date: 2026-12-17  
Rules followed: [FINALS_RULES.md](FINALS_RULES.md) · No database migration · No secrets printed.

## 1. Current Login Page & Demo Routes Audit
- `POST /api/v1/auth/demo-login` (`src/app/api/v1/auth/demo-login/route.ts`) and `src/lib/demo-accounts.ts` exist from Phase 17-A and gate access strictly on server env `DEMO_MODE` (`isDemoModeEnabled()`, zero `NEXT_PUBLIC_` flags).
- `src/app/login/page.tsx` reads `isDemoModeEnabled()` on the server and passes `demoMode` to `src/components/LoginFormClient.tsx`.
- **Root causes found for why seeded people were not showing / used**:
  1. **Local `.env.local` has `DEMO_MODE` unset** (and `SEED_DEFAULT_PASSWORD` / `DEMO_TOTP_SECRETS` unset). Because `DEMO_MODE` defaults to off, `/` and `/login` hide the demo panel and `/api/v1/auth/demo-login` returns `404`.
  2. **Static client list instead of live DB query**: `DemoLoginPanel` previously rendered all static cards from `DEMO_ACCOUNTS` instead of loading live demo-flagged records from the database by selected role (`GET /api/v1/auth/demo-people?role=...` did not exist yet).
  3. **Missing role display codes & Create new patient card**: Doctors/staff lacked stable display codes (e.g., `DR-GM-001`, `DR-CD-002`) stored in `app_metadata.display_code`, and the Patient tab lacked a `"Create new patient"` card routing to `/register?role=patient`.

## 2. Local vs. Vercel Supabase Project Targets
- **Local `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`) host**: `geukjtcyguxafhphmnpg.supabase.co`.
- **Seed scripts (`supabase/seed.ts` and `supabase/seed-demo.ts`)**: Both load `.env.local` first and read `NEXT_PUBLIC_SUPABASE_URL`, so both target `geukjtcyguxafhphmnpg.supabase.co` locally.
- **Vercel project (`sehatsetu` in `.vercel/project.json`)**: Remote Vercel env inspection (`vercel env`) and live Supabase DB queries cannot run inside the offline sandbox (`npm run demo:check` returned `Target Supabase host: geukjtcyguxafhphmnpg.supabase.co`, `DEMO_MODE=unset`, `demo:check failed: fetch failed`). Confirm outside the sandbox that Vercel's `NEXT_PUBLIC_SUPABASE_URL` host matches `geukjtcyguxafhphmnpg.supabase.co`, and set `DEMO_MODE=true`, `SEED_DEFAULT_PASSWORD`, and `DEMO_TOTP_SECRETS` on Vercel for the demo only.

## 3. Verification Script & Seed Status
- Added `scripts/check-demo-data.ts` (`npm run demo:check`): connects via `SUPABASE_SERVICE_ROLE_KEY`, prints ONLY the DB host (`never secrets`), role counts, and each `@sehatsafe.example` + `is_demo` person's display name, role, division/village, and stable code (or `"seed has not run on this database"` when counts are zero).
- `npm run seed:demo -- --confirm-demo-db` (`supabase/seed-demo.ts`) requires `--confirm-demo-db`, logs the target Supabase host before acting, upserts only demo accounts/data with relative dates and stable deterministic IDs/codes, preserves non-demo data, and enrolls/verifies real TOTP factors.
