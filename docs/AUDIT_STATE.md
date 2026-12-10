# Audit & Upgrade State

- **Current Phase**: Phase 6 committed -> executing Phase 7 (Full Checkup, A11y, Performance & Final Report)
- **Git Branch**: `chore/full-audit` (in `sehatsetu/`)
- **Completed**:
  - Phases 0–5 committed (`8ea070a`).
  - Phase 6: Centralized brand in `src/lib/brand.ts` (`Sehaj Sev` / `सहज सेव` / `sehaj-sev`), updated all user-visible strings (`layout.tsx`, `manifest.ts`, `i18n.ts`, `login`, `MfaGate`, `PortalFooter`, `PortalShell`, `prompts.ts`, `README.md`, `docs/*`), updated `public/sw.js` (`sehajsev-emergency-v1`), `rate-limit.ts` prefix (`sehajsev:rl`), `/api/v1/health` (`sehaj-sev`), and tests (`39/39` Vitest, `3/3` E2E).
- **Next**:
  - Phase 7: Axe/Playwright accessibility checks at 360px/768px/1280px + keyboard + Devanagari, Performance/Lighthouse audit, full verification suite (`ai:verify`, `type-check`, `lint`, `test`, `build`, `test:e2e`), write `docs/FINAL_AUDIT_REPORT.md`, commit Phase 7, and deliver compact final summary.
