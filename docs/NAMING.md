# Product Naming Policy (`Sehat Safe`)

Visible product name everywhere is **Sehat Safe** (`सेहत सेफ़`, slug `sehat-safe`), defined centrally in `src/lib/brand.ts`.

## Replaced in Phase 16
- User-visible titles, footers, headers, metadata, manifest, landing copy, patient portal copy, AI prompt headers (`src/lib/ai/prompts.ts`), seed CLI output (`supabase/seed.ts`), `README.md`, and active docs (`DEMO_SCRIPT.md`, `BASELINE.md`, `DEPLOYMENT_AUDIT.md`, `SECURITY_AUDIT.md`, `UI_AUDIT.md`) now use **Sehat Safe**.

## Intentionally Left Alone (Internal / Immutable Identifiers)
| Identifier / Location | Reason Left Alone |
| --- | --- |
| Repo / package directory `sehatsetu/`, `package.json` (`"name": "sehatsetu"`), `supabase/config.toml` (`project_id = "sehatsetu"`) | Preserves repository folder paths, npm workspace name, and Vercel project link (`.vercel/project.json`) without breaking deploys or CI. |
| SQL migration comments (`supabase/migrations/0001`–`0008`) & schema/table identifiers | Migrations `0001`–`0008` are immutable once pushed; schema/table/function identifiers never appear in UI text. |
| Storage/cache keys (`sehatsafe-emergency-v1` in `public/sw.js`, `sehatsafe:rl` in `src/lib/rate-limit.ts`, `sehatsafe:low-data` in `src/lib/brand.ts`, `sehatsafe:language` in `src/lib/patient-i18n.ts`) | Internal browser `localStorage` / Cache API / Redis key namespaces — never displayed to end users; keeping them stable preserves persisted user settings and caches. |
| Fictional seeded demo domain `*.seed@sehatsetu.example` & test URLs (`https://sehatsetu.example.com`) | RFC 2606 `.example` domains used strictly for fictional login fixtures and tests; keeping `supabase/seed.ts` emails stable preserves seeded demo accounts. |
| Historical git log author string (`SehatSetu Audit <audit@sehatsetu.local>`) & historical commit messages cited in `docs/BUILD_TIMELINE.md` / `FINALS_RULES.md` | Rules prohibit rewriting git history or altering verbatim audit quotes. |
