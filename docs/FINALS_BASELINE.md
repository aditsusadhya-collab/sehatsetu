# Finals Audit Baseline

Date: 2026-12-17  
Branch: `fix/finals-audit`  
Starting commit / tag: `94c9d6c` (`pre-finals-audit`)  
Environment: `node v26.14.0`, `npm 11.21.3`

| Check | Command | Outcome | Counts / Notes |
| --- | --- | --- | --- |
| Clean install | `npm ci` | PASS | Exit 0 (`added 483 packages in 54s`) |
| Type-check | `npm run type-check` (`tsc --noEmit`) | PASS | Exit 0 (0 errors) |
| Lint | `npm run lint` (`eslint .`) | PASS | Exit 0 (0 errors) |
| Unit & structural tests | `npm test` (`vitest run`) | PARTIAL / 1 DB-dependent fail | 7/8 files passed, 38/39 tests passed; 1 test failed (`Live Postgres RLS cross-role & cross-ID isolation` in `tests/rls-database.test.ts` — `getaddrinfo ENOTFOUND aws-1-ap-southeast-1.pooler.supabase.com` in offline sandbox) |
| Live DB RLS test | `tests/rls-database.test.ts` (live Postgres suite) | UNVERIFIED | Requires live Postgres/Supabase connectivity; schema/RLS structural checks (3/3) passed offline |
| Production build | `npm run build` (`next build`) | PASS (with network for Google Fonts) | Exit 0 (40/40 static pages generated; sandboxed offline attempt failed fetching `next/font/google` resources from `fonts.googleapis.com`, unsandboxed build passed) |
| AI prompt verification | `npm run ai:verify` (`tsx scripts/verify-ai-prompts.ts`) | PASS | Exit 0 (5 rural conditions, 2 few-shot examples verified) |
| End-to-end tests | `npm run test:e2e` (`playwright test`) | UNVERIFIED | Not run against live Supabase/browser runtime in Phase 0 |
