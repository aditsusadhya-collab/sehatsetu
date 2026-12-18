# Message for New Developer

Hi! Here is the **Sehat Safe** codebase for the 20 Dec finals:

- **Repository**: `<REPO_URL>`
- **Working branch**: `fix/finals-audit` *(or `main` once merged)*
- **Start here**: Read `docs/HANDOFF.md` first — it covers the architecture, all 13 demo personas, Vercel/cron setup, and open finale tasks.

Get started locally:
```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```
*(If port 3000 is busy, run `npm run dev -- -p 3001`.)*

**Important**: Ask me for the `.env.local` secrets through a secure channel (password manager or one-time link) — **there are none in the repo**. Keep `DEMO_MODE=false` on any real database, and avoid adding DB migrations during the finale freeze.

नया डेवलपर नोट: कृपया शुरू करने से पहले `docs/HANDOFF.md` ज़रूर पढ़ें और `.env.local` के सीक्रेट्स सुरक्षित माध्यम से ही माँगें।
