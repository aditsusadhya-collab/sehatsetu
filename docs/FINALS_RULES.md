# Finals Audit Rules

- Product name everywhere visible is "Sehat Safe". Never introduce SehatSetu or Sehaj Sev in user-visible text.
- Make the smallest change that fixes the finding. No new roles, no new modules, no redesign, no model swap.
- No database migration unless the phase explicitly says so and I approve first. No migrations after 18 Dec.
- Every user-visible claim must be true on screen. If a feature cannot be proven in the demo, soften the wording.
- Never print, log or commit secret values. Refer to env vars by name only.
- Never claim a command passed unless you ran it and saw it pass. Mark anything unrun as UNVERIFIED.
- Never rewrite, rebase or backdate git history.
- Demo data stays fictional. No real names, emails or phone numbers anywhere.
- Each phase: re-verify the audit's claim in the CURRENT code first (line numbers in the audit may be stale). If it is already fixed or false, record that and skip.
- Add or update tests for every behaviour change. Run type-check, lint and unit tests before each commit.
- One commit per phase, message `fix(Tn): ...`. Do not push.
- Chat replies stay under 10 lines. Details go in docs/.
- If blocked, write the blocker to docs/FINALS_STATE.md and stop that phase.
