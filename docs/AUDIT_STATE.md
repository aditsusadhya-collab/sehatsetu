# Audit & Upgrade State

- **Current Phase**: Phase 4 committed -> entering Phase 5 (Purposeful Motion and Live Elements)
- **Git Branch**: `chore/full-audit` (in `sehatsetu/`)
- **Completed**:
  - Phase 0–3: Baseline, Security Audit & Fixes, Deployment Audit & Plumbing, UI Audit & Warm Civic Design System (`05716f4`, `80f944f`, `517788f`).
  - Phase 4: Warm Civic UI Implementation (`abf32b4`, `86d7afb`, `db8d388`, Phase 4D):
    - Replaced cool palette with WCAG AA warm ivory/olive tokens (`#FBF8F0`, `#4F5E22`, `#3C4818`, `#D9730D`, `#2E6120`, `#7D5200`, `#B3261E`, `#26231B` focus ring).
    - Loaded `Noto Sans` + `Noto Sans Devanagari` + `Source Serif 4` + `IBM Plex Mono` (`next/font/google`, zero external hosts).
    - Replaced `lucide-react` with `@phosphor-icons/react` via `src/components/Icon.tsx`, added accessible icons on `StatusBadge`, original wordmark, breadcrumbs, `PortalFooter`, and `"Machine-generated, reviewed by clinician"` labels.
    - Fixed `villages?limit=25` mismatch in `health-worker`, `doctor/visits`, and `admin`, and eliminated all 26 `react-hooks/set-state-in-effect` warnings (`eslint .` passes with `0 errors, 0 warnings`; Vitest `38/38`; Playwright `3/3`).
- **Next**:
  - Phase 5: Install `motion` (and check React Bits official CLI / components via `jsrepo` or verified official source into `src/components/motion/`), add purposeful 150–400ms ease-out motion (`CountUp`, `AnimatedList`, `Stepper`, `FadeContent`, `SplitText`/`BlurText` on hero heading only, `ScrollVelocity` civic notice ticker, animated referral/delivery stepper timeline & chart bar draw-in), wire real polling with "Last updated" timestamps on live feeds (`AlertsQueueView`, `ReferralsBoardView`, `pharmacy/deliveries`, `pharmacy/expiry`), add Low-Data / Reduce Motion toggle persisted in localStorage + `prefers-reduced-motion`, commit Phase 5.
  - Phase 6: Centralize brand in `src/lib/brand.ts` and rename `SehatSetu` -> `Sehaj Sev` across all user-visible UI/i18n/README/docs/AI prompts/health/sw cache, commit Phase 6.
  - Phase 7: Full checkup, axe-core/Playwright a11y across 360/768/1280 + keyboard/Devanagari + Lighthouse performance, write `docs/FINAL_AUDIT_REPORT.md`, commit Phase 7.
