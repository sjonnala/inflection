# Routine: finish a PR

Run before you say a task is done.

1. Branch is off the latest `main`, named for the task; nothing pushed to `main`.
2. Re-read the task spec item by item and tick each one against the diff. Done means every item, not the first.
3. `npm run verify` is green locally: typecheck, every Vitest file, production build.
4. Locked files untouched: `git diff --stat main -- src/data/` is empty unless the task is an approved fixture change. Golden saves in `src/test/fixtures/` are only ever added to.
5. Guardrails green: `architecture.test.ts` (headless paths, tokens only, no `any`, 800-line cap) and `governance.test.ts` (KB hash, CLAUDE.md contract, no emojis).
6. New behavior has a test that fails without it. UI changes have a jsdom test; anything only checked in jsdom is listed as such in the PR.
7. A new trap found during the work goes into `docs/TRAPS.md`; a new locked choice into `docs/DECISIONS.md`.
8. Open the PR with Before / After / How, mirroring any repo template. Watch CI to green; fix in one push where possible.
9. Update the task board to DONE_AWAITING_REVIEW with the PR link and verification output. Never mark APPROVED.
