# Audit & Upgrade State

- **Current Phase**: Phase 5 committed -> entering Phase 6 (Rename SehatSetu -> Sehaj Sev)
- **Git Branch**: `chore/full-audit` (in `sehatsetu/`)
- **Completed**:
  - Phase 0–4: Baseline, Security Audit & Fixes, Deployment Audit & Plumbing, UI Audit & Warm Civic Design System implementation (`b095fbb`).
  - Phase 5: Purposeful Motion & Live Telemetry:
    - Added `motion` (`motion/react`) + official React Bits TS-TW primitives (`CountUp.tsx`, `BlurText.tsx`, `ScrollVelocity.tsx`) plus lightweight `FadeContent.tsx`, `AnimatedList.tsx`, `Stepper.tsx`, `BarDrawChart.tsx`, `MotionProvider.tsx`, `LazyMotionWrappers.tsx` (`React.lazy` + `<Suspense>`).
    - Added persistent Low-Data Mode toggle (`sehatsetu:low-data`, auto-respects `navigator.connection.saveData`) + `prefers-reduced-motion` everywhere.
    - Wired real live polling (`useLivePolling.ts`) with `"Last updated"` timestamps in `AlertsQueueView`, `ReferralsBoardView`, `pharmacy/deliveries`, `pharmacy/expiry`, and `pharmacy/forecasts`.
    - Verified Phase 5: `type-check` passed, `lint` (`0` errors, `0` warnings), Vitest (`38/38`), Playwright E2E (`3/3`).
- **Next**:
  - Phase 6: Centralize brand in `src/lib/brand.ts`, rename user-visible strings from `SehatSetu` / `सेहतसेतु` to `Sehaj Sev` / `सहज सेव`, update `sw.js` cache (`sehajsev-emergency-v1`), `rate-limit.ts` prefix (`sehajsev:rl:`), `/api/v1/health` service name (`sehaj-sev`), AI prompts, docs, README, and tests; commit Phase 6.
  - Phase 7: Install `@axe-core/playwright`, run 360px/768px/1280px a11y + keyboard + Devanagari checks + performance/Lighthouse check + full verification suite, write `docs/FINAL_AUDIT_REPORT.md`, commit Phase 7.
