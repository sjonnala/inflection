# CLAUDE.md · Inflection

Replay history's defining business inflection points.

Inflection is an executive backtesting simulator (React 18, Vite 5, Vitest 2, TypeScript 5.6). You take the chair at a real company's turning point, play the period with only what was knowable then, and backtest your plan across 1,000 simulated histories. Live at https://sjonnala.github.io/inflection/ (Vite `base` is `/inflection/`).

This file is a menu. Read it whole, then open only the doc the task needs (index at the bottom).

## Who owns what

| Area | Owner |
| --- | --- |
| This repo, `sjonnala/inflection` (code, CI, Pages deploy) | #mba-ai |
| Knowledge base, `sjonnala/mba-business-os` (the 106 MBA concepts) | #mba-knowledge-bank |
| Game design, Figma prototype and playtesting | Game building |

- **Director** owns design, taste and approval: what ships, how it looks, which numbers are locked. Only the Director marks a task APPROVED.
- **Executor** (you) owns engineering and proof: code, tests, CI, verification output. Work arrives as task-board items (GS-xxx); a finished task goes to DONE_AWAITING_REVIEW. Never edit CYCLE_BUDGET_GATE.

## Hard rules

1. Never push to `main`. Work on a branch and open a PR; the owner merges.
2. Never edit locked fixtures or hashes without Director approval: `src/data/*.json` scenario fixtures, `src/data/narrative.json`, `src/data/kb-skill-tree.json`, parity fingerprints in tests, the concept-set hash below.
3. Never delete golden saves in `src/test/fixtures/`. A schema change adds a new one.
4. Zero emojis in shipped source (`src/test/governance.test.ts`).
5. Zero raw hex, `cubic-bezier` or `font-family` outside `src/styles/tokens.css` (`src/test/architecture.test.ts`).
6. No `any`. No file under `src/` (except `src/data/`) over 800 lines: split it, never raise the cap.
7. Node or Python standard library only for tooling scripts; no new dependencies without the owner's yes.
8. Never fake engine state in tests or dev tools: drive the real store and `Run.step` (`src/state/playDriver.ts`).

## Domain vocabulary

- Archetypes: `graveyard_reversal` (7 Turnaround Cases: Google Reader, Quibi, Stadia, Nokia Mobile, Google Glass, Blockbuster, Chegg) and `contrarian_gauntlet` (8 Contrarian Gauntlets: Amazon, FedEx, Uber, Netflix, Apple, Tesla, Airbnb, Duolingo). Every fixture declares one.
- Modes: `corporate_gm` (kill meter is Sponsor Support = EVA residual + fit - macro drag) and `startup_ceo` (kill meter is min(Board Confidence, Runway Turns x 20)).
- Move risk tiers: `riskTier: "radical"` marks the amber RADICAL BET; everything else is a standard move.
- Variable tiers: Locked World (sourced events), Influenceable Pressures (Political Capital tokens), Your 3-Move Hand.
- One kill-review pitch per run (`Run.killPitchUsed`). A second breach terminates straight into the Post-Mortem.
- Executive profile (GS-701): 5 Roles, 6 Avatars, and simulation mode `rpg` (bounded role modifiers) or `pure_benchmark` (every modifier exactly 0, historical parity).
- Campaign (GS-703): Acts I-III over the 15 cases (`act-1`, `act-2`, `act-3`), the Board Legend Capstone, per-slot Free Play, 3 quests per run, the Framework Codex. Locks gate only the Campaign Journey view; the Archive and ?dev=1 open everything.
- Stakeholders (GS-704): `board_chair`, `cfo`, `product_lead`, `market_investors`, trust 0..100, stances Allied / Supportive / Skeptical / Hostile, neutral 60 in `pure_benchmark`. Trust is derived from the run, never stored; the Council gives three conflicting memos (board, finance, strategy) behind `AdvisorProvider`.
- Blind Chair (GS-801): 5 disguised cases (blockbuster, nokia, fedex, amazon, apple; overlays in `src/data/blindChair/`), CU money, M# move ids, E# event ids. Masking is display-only: ids and numbers never change. Recognition Gate brackets: Blind / Suspect / Historian; sealed stance, REAL vs MODEL Brier, 7-step outcome-first reveal. Forensic Bench: 5 tools, Analyst Hours 4 + 2 per checkpoint. Identifying Industries drill: triple checks, +150 XP once.
- Boardroom (GS-802): C-Suite Panel v2 (`ceo`, `cfo`, `general_counsel`, `audit_chair`, `short_seller`), sealed incentive cards (open at run end, blind at reveal step 4), 3 cross-exam questions per turn. Accrual Reversal Ledger: 2 quarter-end gaps per blind run, beat then compounding drag in derived trust and later filings' Beneish M, never in `Run.step`. Daily Tape: date-seeded, REAL Brier, streak, +40 XP once a day, optional `dailyTape` slot record, injectable store clock.

## Architecture contract (zero-UI paths)

- `src/domain`, `src/engine`, `src/state` are pure TypeScript: no `.tsx`, no React, no CSS, no `document` or `window`.
- `src/app/useGameStore.ts` is the only React binding to the headless store (`useSyncExternalStore`).
- `src/views` and `src/components/ui` render; they read state through `src/state/selectors.ts`.
- `src/styles/tokens.css` is the single source of design tokens (`--gs-*` values, `--z-*` layers).
- Narrative copy lives in `src/data/narrative.json`, apart from the engine fixtures, so parity numbers never move.
- Saves carry `schemaVersion` and load through `migrateSavedState` in `src/state/persistence.ts`.
- `src/engine/eventBus.ts` (typed events) and `src/engine/commandLog.ts` (replayable commands) are observations only; the store emits and records, and the engine never reads them back.
- Headless SDK entry point: `createInflectionEngine({ storage?, advisorProvider? })` in `src/engine/sdk.ts` (GS-704) wraps the store for Node hosts, tests and future shells. It is the one engine module that imports `src/state`.
- Enforced by `src/test/architecture.test.ts` and `src/test/governance.test.ts`.

## DESIGN.md contract

UI follows DESIGN.md from the Figma prototype: Obsidian/Bunker/Graphite surfaces, Paper/Bone text, Sage for success and the fan, Vermilion for danger and the kill line, Amber only for radical bets and highlighted weak signals. Prose capped at 65ch, money and percentages in mono tabular numerals, staggered entry, press scale 0.97, reduced motion respected. Change a color, timing or layer in `tokens.css`, never in a component.

## Knowledge-base pin

`src/data/kb-skill-tree.json` is generated from `sjonnala/mba-business-os` and pinned:

- commit `35b6027` (merge of mba-business-os PR #11, Wave M9: adds `a500-16` and `a500-17`)
- `conceptCount` 106
- `conceptSetHash` `sha256:7009691036c5da76a356ecdfad7b53ce173c3bc73bbcb51f87543f56a7259904`

The hash is SHA-256 over ASCII-sorted `id|pillarId|courseCode\n` lines; CI recomputes it. To move the pin, regenerate the JSON from the new commit and update `source` and this file together (Director approval).

## Commands

```
npm ci
npm run verify   # typecheck + vitest + vite build; must stay green
npm run dev      # then open /inflection/?dev=1 for the Dev Jump Bar
```

CI (`.github/workflows/ci.yml`) runs `npm ci && npm run verify` on every PR. `deploy-pages.yml` publishes `main` to GitHub Pages.

## Doc index (read when)

- `docs/DECISIONS.md`: before proposing any design, architecture or tooling change. Check the Rejections list first.
- `docs/TRAPS.md`: before touching the store, overlays, popovers, Blind Chair masking, keyboard handling, the tornado worker or KB IDs.
- `docs/routines/add-scenario.md`: adding or recalibrating a scenario fixture.
- `docs/routines/finish-pr.md`: before you say a task is done or open a PR.
- `docs/routines/visual-qa.md`: after any UI change, before handing back for browser QA.
- `README.md`: product overview, scenario table, approved survival numbers.
- `src/test/parity.test.ts`, `src/test/gs303.test.ts`, `src/test/wave4.test.ts`, `src/test/gs803.test.ts`: the locked fingerprints (gs803 also pins the 13 earlier fixtures, overlays and golden saves byte-for-byte).
- `src/test/playtest-bot.test.ts`: the 15 x 4 persona smoke bot and the New run fingerprint test.
- `src/test/saves.test.ts` and `src/test/fixtures/`: save schema and golden saves.
- `src/test/campaign.test.ts` and `src/test/campaign.ui.test.tsx`: Acts, unlock rules, quests, quest XP idempotency and the Codex.
- `src/test/stakeholders.test.ts`, `src/test/stakeholders.ui.test.tsx` and `src/test/rpg-stress.test.ts`: trust, the Council, the SDK and the 78-run stress test.
- `src/test/blindChair.test.ts`, `src/test/blindSession.test.ts` and `src/test/blindChair.ui.test.tsx`: masking ratio invariance and zero-tell gates, brackets, Brier split, reveal, the bench and the drill.
