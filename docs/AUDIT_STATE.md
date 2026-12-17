# Audit & Upgrade State

- **Current Phase**: ALL PHASES (0–7) COMPLETE on branch `chore/full-audit`
- **Git Branch**: `chore/full-audit` (in `sehatsetu/`)
- **Completed**:
  - Phase 0: Baseline (`docs/BASELINE.md`), Project Map (`docs/PROJECT_MAP.md`), `.gitignore` hygiene.
  - Phase 1: Security Audit (`docs/SECURITY_AUDIT.md`), `src/proxy.ts` nonce CSP + portal guard, XSS fixes, fail-closed rate limiting, route hardenings, `eslint-config-next@16.5.1`.
  - Phase 2: Deployment Audit (`docs/DEPLOYMENT_AUDIT.md`), `docs/DEPLOY.md`, `vercel.json`, GET/POST cron, env boot validation, `/api/v1/health/ready`, error/loading/robots/manifest/icon/sw.js, `seed.ts` guard, IST dates.
  - Phase 3: UI Audit (`docs/UI_AUDIT.md`) & Warm Civic WCAG AA Design System (`docs/DESIGN_SYSTEM.md`).
  - Phase 4: Warm civic implementation across all 30 pages & shared views, Phosphor `<Icon>`, 0 cool colors, 0 React 19 lint errors/warnings.
  - Phase 5: React Bits motion components (`BlurText`, `CountUp`, `ScrollVelocity`, `FadeContent`, `AnimatedList`, `Stepper`, `BarDrawChart`), Low-Data toggle, `prefers-reduced-motion`, live polling timestamps.
  - Phase 6: Centralized brand (`src/lib/brand.ts`) updated to `Sehat Safe` / `सेहत सेफ़` (`sehat-safe`), custom `<BrandLogo />` implemented across headers, footer, login, register, `icon.svg`, `public/logo.svg`, and `manifest.ts`, humanized fonts (`Hind`, `Lora`, `Tiro Devanagari Hindi`, `DM Mono`).
  - Phase 7: Axe WCAG 2.1 AA E2E across 360/768/1280px, `39/39` Vitest at that snapshot (with live Postgres RLS; expanded in later phases to 10 Vitest files / 67 tests), `docs/FINAL_AUDIT_REPORT.md`, removed old Dhanvantari root files, pushed migrations `0001`–`0008` & seeded remote Supabase (`NEXT_PUBLIC_SUPABASE_URL`, project ref redacted), installed Vercel CLI (`68.9.0`).
- **Later Finals Audit (branch `fix/finals-audit`)**: Tracked in `docs/FINALS_STATE.md` and `docs/DOC_CODE_CONSISTENCY.md`.
- **Next**:
  - Authenticate Vercel CLI (`vercel login`), run `vercel link`, provide Upstash Redis REST credentials (or opt-in fallback), and deploy (`vercel --prod`).
