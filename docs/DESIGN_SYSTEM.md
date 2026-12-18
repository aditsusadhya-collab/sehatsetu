# Sehat Safe — Warm Civic Health Portal Design System

Target standard: Government-grade, warm parchment & olive institutional UI, tested against WCAG 2.1 AA on public pages (`>= 4.5:1` normal text, `>= 3:1` UI components & large display), zero cool blues/purples/slates, zero gradients or glass effects, `360px` mobile-first, bilingual English + Hindi (Devanagari).

## 1. Color Tokens (Preserving Tailwind Token Names in `tailwind.config.ts`)

| Token Name | Hex Value | Role & Usage Rule |
| --- | --- | --- |
| `canvas` | `#FBF8F0` | Warm ivory parchment page background |
| `surface` | `#FFFFFF` | Card, table, modal, and form field background |
| `border` | `#E1DAC4` | 1px subtle structural borders and card hairlines |
| `border-strong` | `#8F866F` | Interactive input/button borders requiring `>= 3:1` non-text contrast |
| `ink` | `#26231B` | Primary body text, table cells, headings fallback |
| `muted` | `#625B4A` | Secondary captions, timestamps, helper labels |
| `primary` | `#4F5E22` | Olive institutional primary action buttons & active highlights |
| `primary-dark` | `#3C4818` | Civic header/footer background, H1/H2 headings, primary hover |
| `primary-soft` | `#EBF0DA` | Soft warm olive tint for selected pills, active nav, notices |
| `gov-saffron` | `#D9730D` | Accent top rule (4px / `h-1`), active indicator borders, dark-text badges only (NEVER text on light canvas) |
| `gov-green` | `#3C7A2B` | Status/accent secondary green aligned with `status-ok` |
| `status-ok` | `#2E6120` | Verified / normal status text & icon (`#3C7A2B` adjusted for `>= 4.5:1` inside tinted pill) |
| `status-ok-bg` | `#E8F2E2` | Soft sage pill background |
| `status-warn` | `#7D5200` | Watch / pending status text & icon (adjusted from `#9A6700` which measured `4.41:1` on `#FDF3DC`) |
| `status-warn-bg` | `#FDF3DC` | Soft amber parchment pill background |
| `status-urgent` | `#B3261E` | Urgent alert / critical status text & icon |
| `status-urgent-bg` | `#FBE9E7` | Soft terracotta alert banner background |
| `info` | `#6B5A3A` | Neutral clinical / machine-generated notice ink |
| `info-bg` | `#F3EFE4` | Warm neutral notice fill |

**Focus Ring**: `outline: 2px solid #26231B; outline-offset: 2px;`

## 2. Verified WCAG 2.1 AA Contrast Ratios

Calculated via sRGB relative luminance ($L = 0.2126R + 0.7152G + 0.0722B$):

| Text / Foreground on Background | Ratio | WCAG AA Threshold | Outcome |
| --- | --- | --- | --- |
| `ink` `#26231B` on `canvas` `#FBF8F0` | **14.78 : 1** | 4.5 : 1 (AAA >= 7:1) | **PASS** |
| `ink` `#26231B` on `surface` `#FFFFFF` | **15.69 : 1** | 4.5 : 1 (AAA >= 7:1) | **PASS** |
| `muted` `#625B4A` on `canvas` `#FBF8F0` | **6.35 : 1** | 4.5 : 1 | **PASS** |
| `muted` `#625B4A` on `surface` `#FFFFFF` | **6.74 : 1** | 4.5 : 1 | **PASS** |
| `#FFFFFF` on `primary` `#4F5E22` | **7.10 : 1** | 4.5 : 1 | **PASS** |
| `#FFFFFF` on `primary-dark` `#3C4818` | **9.85 : 1** | 4.5 : 1 | **PASS** |
| `primary-dark` `#3C4818` on `primary-soft` `#EBF0DA` | **8.45 : 1** | 4.5 : 1 | **PASS** |
| `primary-dark` `#3C4818` on `canvas` `#FBF8F0` | **9.28 : 1** | 4.5 : 1 | **PASS** |
| `ink` `#26231B` on `gov-saffron` `#D9730D` | **4.79 : 1** | 4.5 : 1 | **PASS** |
| `gov-saffron` `#D9730D` rule/icon on `canvas` `#FBF8F0` | **3.09 : 1** | 3.0 : 1 (UI / graphic only) | **PASS (rules/fills only)** |
| `status-ok` `#2E6120` on `status-ok-bg` `#E8F2E2` | **6.40 : 1** | 4.5 : 1 | **PASS** |
| `status-ok` `#3C7A2B` on `canvas` `#FBF8F0` | **4.93 : 1** | 4.5 : 1 | **PASS** |
| `status-warn` `#9A6700` on `status-warn-bg` `#FDF3DC` | *4.41 : 1* | 4.5 : 1 | *FAIL -> Adjusted below* |
| `status-warn` `#7D5200` on `status-warn-bg` `#FDF3DC` | **6.18 : 1** | 4.5 : 1 | **PASS (Adjusted)** |
| `status-urgent` `#B3261E` on `canvas` `#FBF8F0` | **6.16 : 1** | 4.5 : 1 | **PASS** |
| `status-urgent` `#B3261E` on `status-urgent-bg` `#FBE9E7` | **5.58 : 1** | 4.5 : 1 | **PASS** |
| `info` `#6B5A3A` on `canvas` `#FBF8F0` | **6.28 : 1** | 4.5 : 1 | **PASS** |
| `info` `#6B5A3A` on `info-bg` `#F3EFE4` | **5.80 : 1** | 4.5 : 1 | **PASS** |
| `ink` `#26231B` focus ring on `surface` `#FFFFFF` | **15.69 : 1** | 3.0 : 1 | **PASS** |

## 3. Typography (`next/font/google`, Self-Hosted)
- **Body**: `Hind` (`400`, `500`, `600`, `700`) with native `latin` + `devanagari` subsets — variable `--font-body`. Base size `16px`, `line-height: 1.55`.
- **Headings**: `Lora` (`500`, `600`, `700`) paired with `Tiro_Devanagari_Hindi` (`400`) — variable `--font-serif`, `--font-serif-hi` (`font-serif` utility on `h1`, `h2`, wordmark).
- **IDs / Tokens / Clinical Numbers**: `DM_Mono` (`400`, `500`) — variable `--font-mono` with `font-variant-numeric: tabular-nums`.
- **Removed**: `Source Sans 3`, `IBM Plex Mono`, `BlurText` hero blur reveal.

## 4. Layout, Chrome & Components
- **Radius & Borders**: `4px–6px` (`rounded` / `rounded-md`), `1px solid border` (`#E1DAC4`), zero heavy drop shadows (`shadow-none` / subtle `shadow-sm` only on dialogs).
- **Header**: Thin `4px` (`h-1`) top rule in `#D9730D`, original clean medical-cross geometric wordmark (no Ashoka Chakra, State Emblem, or flag), breadcrumbs on inner portal pages, EN / हिंदी toggle, always-accessible `108 / 112` emergency bar.
- **Data Displays**: Structured tables (`<table>`), definition lists (`<dl>`), semantic notice boxes (`<aside>` / left-bordered boxes).
- **Footer**: Accessibility statement anchor, Help / Emergency link, Contact line, and prominent `"Demo data — fictional village records only"` notice.

## 5. Institutional Iconography (`@phosphor-icons/react` Wrapper)
- Replace `lucide-react` with `@phosphor-icons/react` wrapped in `src/components/Icon.tsx` (`size`, `aria-hidden` by default when paired with visible label, `aria-label` when standalone).
- Domain mapping:
  - Doctor / Consultation: `Stethoscope`
  - Medicines / Dispense / Prescriptions: `Pill`
  - Urgent / Ambulance: `Ambulance` / `WarningCircle`
  - Records / Clipboard / Check-in: `ClipboardText`
  - Clinic / Facility / Village: `Hospital` / `MapPin`
  - Referrals: `ArrowsLeftRight` / `ArrowRight`
  - Schedule / Visits: `Calendar`
  - Patient QR: `QrCode`
  - Pharmacy Delivery: `Truck`
  - Status (`StatusBadge`): `CheckCircle` (`ok`), `Warning` (`watch`), `Siren` / `WarningOctagon` (`urgent`), `Info` (`neutral`) — **status never relies on color alone**.
- **AI / Machine-Generated Outputs**: Labelled explicitly `"Machine-generated, reviewed by clinician"` (no sparkles, robots, or decorative icons).
