# Sehat Safe (`sehatsetu` package) — Phase 3 UI Audit Report

Date: 2026-12-09 | Branch: `chore/full-audit` *(Historical pre-remediation snapshot; visual tokens, Phosphor icons, typography `Hind`/`Lora`/`Tiro Devanagari Hindi`/`DM Mono`, React 19 `useEffect` hooks, and patient-portal Hindi `src/lib/patient-i18n.ts` were subsequently updated in Phases 4–11 on `chore/full-audit` and `fix/finals-audit`.)*

## 1. Visual Palette & Cool-Color Findings (`3.1`)
- **Cool primary / accent palette (`tailwind.config.ts:11-26`)**: Uses cool slate/blue palette (`canvas #F8FAFC`, `primary #2563EB`, `primary-dark #1E3A8A`, `primary-soft #E0F2FE`, `ink #1F2937`, `muted #4B5563`, `border #CBD5E1`, cool green `#15803D` / `#DCFCE7`).
- **Global focus / base styles (`src/app/globals.css:8-34`)**: Hardcodes `#F8FAFC`, `#1F2937`, and blue focus outline `#2563EB`.
- **Hardcoded Tailwind `blue-700` classes (5 occurrences)**:
  - `src/app/admin/page.tsx:278`
  - `src/app/login/page.tsx:101`
  - `src/app/patient/qr/page.tsx:109`
  - `src/app/patient/records/page.tsx:238`
  - `src/components/MfaGate.tsx:164`
- **Hardcoded SVG/canvas hex literals**:
  - `src/components/VillageClusterMap.tsx:116-165` (`#94A3B8`, `#1E3A8A`, `#E0F2FE`, `#2563EB`, `#CBD5E1`, `#1F2937`, `#4B5563`, `#15803D`, `#FFFFFF`)
  - `src/app/patient/qr/page.tsx:60` (`#1F2937`, `#FFFFFF` passed to QR generator)

## 2. Gradients, Glassmorphism, Motion & Visual Restraint (`3.1`)
- **Gradients / Backdrop blur / Neon glow**: Verified **0** occurrences of `bg-gradient`, `backdrop-blur`, or neon/glow effects across `src/`.
- **Pulse animations**: Only `animate-pulse` on `src/app/loading.tsx` and `src/components/PortalLoadingSkeleton.tsx` (added in Phase 2); must respect `prefers-reduced-motion` in Phase 4/5.

## 3. Icons, Emoji & Hype/AI Copy (`3.1`, `3.5`)
- **Icon usage**: `lucide-react` is installed in `package.json`, yet **0** files in `src/` import it or any icon set. `StatusBadge.tsx` currently relies on a plain colored dot + text label rather than semantic accessible icons (`ok`, `watch`, `urgent`).
- **Emoji**: Verified **0** medical/robot/sparkle emojis in `src/`.
- **AI copy**: Verified **0** marketing hype strings (`AI-powered`, `AI-driven`); 6 descriptive clinical/consent strings mention `"AI"` (`src/app/doctor/patients/[id]/page.tsx:472`, `src/app/patient/page.tsx:186`, `src/app/patient/privacy/page.tsx:21-22`, `src/app/patient/records/page.tsx:137,138,200,212`, `src/components/PatientTimelineView.tsx:321`). These should be paired with clear `"Machine-generated, reviewed by clinician"` labels per `3.5`.

## 4. Typography, Hierarchy & Branding (`3.3`, `3.4`)
- **Fonts (`src/app/layout.tsx`, `tailwind.config.ts`)**: Currently loads `Source Sans 3` + `Noto Sans Devanagari`; lacks `Source Serif 4` for headings and `IBM Plex Mono` (with `tabular-nums`) for clinical IDs, vitals, QR tokens, and stock numbers.
- **Wordmark & Civic Header (`src/components/PublicHeader.tsx`)**: Uses `"SS"` monogram + tricolor hairline strip (`bg-gov-saffron`, `bg-surface`, `bg-gov-green`) and lacks breadcrumbs and footer links for Accessibility, Help, Contact, and explicit `"Demo data"` disclaimer across portals.
- **Emblems**: Verified **0** uses of State Emblem of India, Ashoka Chakra, or national flags.

## 5. Accessibility, 360px Mobile & i18n Coverage (`3.1`)
- **Focus States**: Focus outline uses `#2563EB` (`2px solid`, `2px offset`) — needs shift to `#26231B` (`15.69:1` on surface) per `3.2`.
- **Hindi / Devanagari**: `src/lib/i18n.ts` covers public routes (`/`, `/login`, `/register`, `/emergency`) and `PortalShell` nav/sign-out/emergency bar; inner portal views (`patient/*`, `health-worker/*`, `doctor/*`, `pharmacy/*`, `admin`) still render predominantly English labels even when `actor.language === 'hi'`.
- **360px Mobile & States**: Landing page passes 360px horizontal overflow Playwright check; all data-fetching pages include loading/error/empty states directly or via shared view components (`AlertsQueueView`, `ReferralsBoardView`, `PatientTimelineView`, `VillageClusterMap`).
- **Deferred React 19 Lint Findings**: 26 client components call `setState` inside `useCallback` triggered synchronously by `useEffect` (`react-hooks/set-state-in-effect` warnings from `eslint-config-next@16.5.1`), scheduled to be refactored cleanly in Phase 4.
