# Decisions

Locked architectural and design decisions, oldest first. Each line is settled: change one only with the Director's approval, and add a new dated entry rather than editing an old one. Proposals that were turned down are in **Rejections** at the end; do not re-propose them.

## Log

### GS-201 · PR #1 · Playable web MVP

- Vite + React 18 + TypeScript, static site on GitHub Pages at base `/inflection/`.
- Pure layers: `src/domain`, `src/engine`, `src/state` hold no React, CSS or DOM. The store is a plain external store; `src/app/useGameStore.ts` is the only React binding.
- Engine numerics and RNG consumption order are identical to the Director-approved GS-102/GS-202 engine (mulberry32, seed 20051007, 1,000 trials), so survival numbers and FNV-1a fingerprints reproduce exactly. Parity tests pin them.
- Every scenario is data: a validated JSON fixture plus one row in `SCENARIO_REGISTRY`; no screen changes to add one.
- Every color, font and motion value lives in `src/styles/tokens.css`; components use `var(--gs-*)` only. Architecture tests enforce it.
- The sensitivity tornado runs off the main thread in a Web Worker, with a synchronous fallback.

### GS-301 · PR #2 · Operator's Playbook, live QA fixes, KB governance

- Narrative copy (briefings, weak signals, inbox, assumptions, comparables) lives in `src/data/narrative.json`, apart from the approved engine fixtures.
- `kb-skill-tree.json` is pinned to `sjonnala/mba-business-os` @ `e34abd5` with a SHA-256 concept-set hash checked in CI. IDs flow one way: mba-business-os, then the skill tree, then this repo.
- Exactly one kill-review pitch per run (`Run.killPitchUsed`); a second breach terminates into the Post-Mortem.
- New run, checkpoint and scenario switches do a full clean reset of run-scoped state (`freshRunState`).
- Every telemetry number is rounded once, in `src/state/selectors.ts`, never in a view.
- One reused tornado worker per page.
- Move cards are containers, not buttons; concept pills sit beside the select control.
- CLAUDE.md at the repo root states the contract and is checked by `governance.test.ts`.

### Dec 1 · Rename

- Graveyard Shift became Inflection; the repo is `sjonnala/inflection`. Track labels: Turnaround Cases (`graveyard_reversal`) and Contrarian Gauntlets (`contrarian_gauntlet`).

### GS-303 · PR #3 · Uber and Google Stadia

- Fixtures stay pure engine data; Uber and Stadia narrative moved into `narrative.json` so `scenario.schema.json` stayed unchanged.
- Stadia recalibrated (strategicValue payoffs x0.7, 2022 cost review adds -6) as a design calibration; the first four fingerprints untouched.

### GS-404 · PR #4 · 13-case library

- The seven Wave 4 scenarios are copied unchanged from the approved GS-401, GS-402 and GS-403 Drive proofs.
- Lobby: mono counts on the track pills and instant search over names, years, eras, lessons and lesson concepts.
- Popover text wraps inside the box; Escape closes the innermost layer first via a capture-phase listener.

### GS-501 · PR #5 · Studio hardening

- Open overlays that must escape a card (the Concept Reference Popover) are portaled into `document.body` with `position: fixed`, placed from the trigger's `getBoundingClientRect()` and clamped to the viewport.
- Stacking order is a token scale in `tokens.css`: `--z-telemetry` < `--z-dev-bar` < `--z-scrim` < `--z-overlay` < `--z-popover`. No literal z-index in components or CSS rules.
- Saves carry `schemaVersion` (`SAVE_SCHEMA_VERSION = 1`). Every read goes through the pure `migrateSavedState`, which never throws. The storage key stays `inflection.save.v1`; the version lives inside the payload. A payload from a newer build is treated as unknown and the game starts clean.
- Pre-GS-501 saves (fixed `version: 1` tag, no `schemaVersion`) are schema v0. Golden saves for every version live in `src/test/fixtures/` and are never deleted.
- Tests and dev tools drive the real store through `src/state/playDriver.ts`; nothing re-implements the turn loop.
- The Dev Jump Bar and Bug Snapshot exist only with `?dev=1` in the URL.
- Source files under `src/` (outside `src/data/`) are capped at 800 lines.
- `CLAUDE.md` is a menu under 120 lines; detail lives in `docs/`.
- Post-mortem survival backtests are memoized per scenario (deterministic inputs, identical results).

### GS-601 · PR #6 · Brier calibration and the Executive Forecasting Loop

- The survival forecast is optional and run-scoped. It is offered in the War Room before the first turn of a run (from any checkpoint): five presets (10, 25, 50, 75, 90%) lock in one click, a slider covers the rest, and Skip, or simply resolving the turn, records nothing. It resets with every new run, rewind and scenario (`freshRunState`).
- A forecast is scored when the run ends: against the binary outcome (`brierBinary`, the true Brier score; survived means status `won`) and against the 1,000-trial survival rate of the plan actually played, from the same checkpoint, seed and difficulty (`brierExpected`). That rate is the Post-Mortem's existing `policySurvivalPct`, so scoring adds no engine work.
- The headline "Brier score" is `brierBinary`. "Calibration accuracy" is `calibrationScore(brierExpected)`, and the bias tag uses the mean signed error against the engine (inclusive 0.08 band). The math lives in `src/domain/calibration.ts`; every calibration number is formatted in `src/state/selectors.ts`.
- Saves are `SAVE_SCHEMA_VERSION = 2` with `calibrationHistory` (newest first, capped at 100). v0 and v1 saves migrate with an empty history; `save-v2.json` is the new golden save.

### GS-701 · PR #7 · RPG Engine Pillar 1: roles, avatars, event bus, command log

- The KB pin moves to mba-business-os `30d36f3` (Wave M8): 104 concepts, `conceptSetHash` `sha256:5a2c7b0d...b47`. The five new concepts are m502-08, m510-03, mk554-06, e510-05 and qm501-02.
- Five roles (`src/domain/character.ts`), each with five 1-10 stats, a strength and a trade-off. Modifier math lives only in `src/engine/characterModifiers.ts`, keyed on the pillars a move cites (via its concept IDs) and its `riskTier`. Move modifiers are bounded to [-4, +6] and pitch modifiers to [0, +6]. The first matching rule applies, so a move never stacks two role terms. Contrarian Operator's "defensive" means a standard move with base odds 60 or more.
- Pure Benchmark mode, no role, or no role context gives exactly 0 on every modifier. The engine keeps its arithmetic identical when the modifier is 0, so all 13 locked fingerprints reproduce bit for bit. The default profile has no role.
- A Run carries a serializable `RoleContext` fixed when the run starts. A role or mode change applies from the next run, never mid-run. In RPG Mode with a role, modifiers apply to every simulation of the player's own plan (live War Room, Lab backtest, tornado, Post-Mortem survival). The real-history reference lines always run with no role.
- Screen 4 shows `base · difficulty · hindsight · macro · role = target`. The role term and its reason appear only when the term is non-zero. The kill review names the pitch modifier.
- Six avatars carry an `assetSlots` manifest (2D portrait, sprite sheet, 3D glb, voice, idle animation; null until art lands) and an accent from tokens.css aliases. Today they render as a monogram in a geometric emblem.
- The event bus (`src/engine/eventBus.ts`) gives every event a monotonic `seq` and an injectable-clock `timestamp`. Events are observations only, and nothing in the engine reads them back. XP, quest, level, stakeholder and achievement types are reserved for later pillars.
- The command log (`src/engine/commandLog.ts`) holds the current run's commands. It opens with a profile snapshot and START_RUN. A rewind under the same seed and difficulty extends it; anything else starts a new log. `replayRunCommands` reproduces the live run's `runFingerprint` exactly. ATTEMPT_KILL_PITCH records the engine's automatic pitch and does not trigger one.
- The profile persists as optional `profile` and `onboardingDismissed` fields on `SAVE_SCHEMA_VERSION = 2`. They are written only once set, so all three golden saves load unchanged and no new golden save is needed.
- The Lobby's first-visit onboarding panel is inline and dismissible, and never blocks a case card. It hides once both an avatar and a role are picked.

### GS-702 · PR #8 · RPG Engine Pillar 2: XP, ranks, perks, mastery, profile slots

- XP is earned only from demonstrated skill, and only when a run finishes: 25 per resolved turn (40 when a radical move succeeded, 15 when every move missed), decision quality x 2 (0-200), 150 for a win, 75 the first time a scenario is won in a slot, and one forecast bonus (120 Well-Calibrated or else 50 for a Brier score of 0.15 or better; they never stack). The first review of each concept pays 15. Constants live in `src/domain/progression.ts`; award math in `src/engine/progressionEngine.ts`.
- Anti-grind: a run award is keyed by scenario, checkpoint, seed, difficulty and `runFingerprint`, so replaying the identical run pays 0 and the Post-Mortem says so. A killed run still earns its turn and decision-quality XP. Legacy saves are not retro-paid.
- Six ranks: Associate 0, Director 400, Vice President 1,000, General Manager 2,000, Chief Executive 3,500, Board Legend 5,500. Perk slots are 0, 1, 1, 2, 2, 2 (max 2). Five perks unlock by rank; their modifier math lives only in `src/engine/perkModifiers.ts`.
- Perks are locked into the `RoleContext` at run start (recorded as SET_ACTIVE_PERKS in the command log) and apply only in RPG Mode. Pure Benchmark and every real-history reference line give exactly 0, so all locked fingerprints hold. Stage-Gate Discipline and Ecosystem Builder add +3 to moves citing their concepts; Board Whisperer adds +4 to the kill-review pitch; Bridge Architect adds 0.3 turns of burn as starting cash on Startup CEO cases; Calibrated Forecaster adds 25% of the run's XP when the Brier score is 0.15 or better. Screen 4 shows a separate `perk` term and reason when it is non-zero.
- Mastery is monotonic per concept: unseen, reviewed (first review), applied (a resolved move cited it), mastered (cited by a successful move). Pillar and overall percentages weight reviewed 1, applied 2, mastered 3. XP and mastery accrue in Pure Benchmark too.
- Saves are `SAVE_SCHEMA_VERSION = 3`: three isolated slots, each with profile, progression, mastery, runs, Lesson Cards, forecasts and drill counters, plus `activeSlotId`. v0, v1 and v2 migrate whole into slot-1. The playbook and onboarding flags stay device-wide. `save-v3.json` is the new golden save, generated by driving the real store.
- Export writes the active slot as `inflection.profile` JSON. Import is strict (512 KB cap, format and version checked, profile and progression required), then sanitized field by field, and replaces only the active slot. Switching or importing a slot ends the current run; the profile modal stays open.

### GS-703 · PR #9 · RPG Engine Pillar 3: campaign Acts, quests, Framework Codex

- The 13 cases form three Acts (`src/domain/campaign.ts`): Act I Survival Foundations (reader, quibi, airbnb), Act II Platform & Disruption Wars (netflix, nokia, blockbuster, glass, stadia), Act III Contrarian Legends (amazon, fedex, uber, apple, tesla). Act II opens at 2 Act I wins or 400 XP (Director); Act III at 2 Act II wins or 1,400 XP. The Board Legend Capstone needs 3 Act III wins and an average binary Brier of 0.20 or better over at least 3 scored forecasts. Unlock math is pure, in `src/engine/campaignEngine.ts`.
- A win is any scenario in `completedScenarios` or any `won` run in the slot's history, so legacy saves get campaign credit on load with no migration and no new XP.
- Locks guide only the Campaign Journey view. The Archive / Free Play view, `openScenario`, `quickStart`, the Playbook and the ?dev=1 Jump Bar never check them, and ?dev=1 opens every Act in the journey too. The per-slot Free Play toggle opens every Act without counting as earned. The Lobby still lands on the Archive (the existing 13-case UI tests and muscle memory depend on it); the journey is one click away.
- Campaign progress is an optional `campaign` record inside a v3 slot (`freePlayUnlocked`, paid quest keys, achievements). It is absent until first used, so `SAVE_SCHEMA_VERSION` stays 3 and the v0-v3 golden saves load and round-trip byte-for-byte. Import and export carry it with the slot.
- Quests (`src/domain/quests.ts`, `src/engine/questEngine.ts`): every run gets Survive Kill Review (+100 on a win), a mode bonus (Capital Steward: 2.0+ turns of runway on startup_ceo; Sponsor Shield: Sponsor Support 45+ on corporate_gm; +50) and a role bonus (+50): Contrarian Conviction (land 2+ radical bets) for contrarian_operator, product_founder and growth_strategist when 2+ radical moves are reachable from the checkpoint, otherwise Calibrated Mind (locked forecast within 10 points of the 1,000-trial survival rate). Assignment is deterministic from case, checkpoint and role. Quests only read the run, so no parity number moves.
- Quest XP is keyed `quest:<scenarioId>:<questId>` per slot and pays once, ever, whatever the seed or checkpoint. It folds into the Post-Mortem XP card as one `Quest rewards` line, so `runXp.awarded` is still everything the run paid. Contrarian Conviction can complete on a killed run; the survival quests cannot.
- Post-run events now run RUN_COMPLETED, QUEST_COMPLETED (one per completed quest, with the XP paid now), XP_EARNED / LEVEL_UP (run and quest XP as one award, one rank-up), then ACHIEVEMENT_UNLOCKED (Act I/II clear at 2 wins, Act III clear at 3, the capstone), each announced once per slot.
- The Framework Codex (`src/engine/codex.ts`, `src/views/CodexDrawer.tsx`) indexes all 104 concepts with mastery, the cases whose moves cite them and the MBA Business OS deep link. The board named `src/ui/CodexDrawer.tsx`; the repo has no `src/ui`, so it sits with the other views. Opening a concept calls the existing `reviewConcept` (+15 XP once, CONCEPT_REVIEWED).

### GS-704 · PR #10 · RPG Engine Pillar 4: stakeholders, Council intelligence, headless SDK

- Four stakeholders per run (`src/domain/stakeholders.ts`): board_chair, cfo, product_lead, market_investors, with titles by mode (Board Chair / Executive Sponsor, Chief Financial Officer / Finance Partner, Head of Product & Engineering, Public Market & Investors / Customers & Ecosystem). Trust is an integer 0..100; stances are Allied 70+, Supportive 50-69, Skeptical 30-49, Hostile under 30.
- Trust is derived, never stored (`src/engine/stakeholders.ts`): a pure fold over the Run's scenario, checkpoint, role context and turn records. Pure Benchmark Mode (or no role context) starts all four at 60. RPG Mode adds a meter tilt (distance to the kill line, capped at 8), a runway or EVA tilt on the CFO and a role tilt (each role wins one camp, costs another, capped at 10). Each turn shifts each stakeholder by at most 10. Nothing in `Run.step`, `backtest` or the tornado reads it, so no fingerprint or save schema moves and `freshRunState` needs no new field.
- STAKEHOLDER_SHIFT (payload now carries trust, stance, turn and scenarioId) is emitted in `resolveTurn` after TURN_RESOLVED / KILL_REVIEW_TRIGGERED and before `finishRun`, one per nonzero shift, so the GS-703 post-run event order holds.
- Council (`src/engine/councilIntelligence.ts`): three memos (Board / Sponsor, CFO / Finance, Product / Strategy Lead) from a deterministic rules provider grounded in the meter gap, runway or EVA residual, turns left, stakeholder trust, role and hand odds. Finance and Strategy never back the same move while two are affordable; the Board sides with Finance when the meter is within 10 of the line or board trust is under 40. Allied seats quote the d100 target; the rest give its direction. Every cited ID passes `KB_IDS` (`sanitizeBrief`); the five Wave M8 anchors are cited across the 13 cases. The four GS-301 advisors and their two consults per turn stay below the memos (`council.test.ts` depends on them).
- `AdvisorProvider { id; brief(ctx) }` takes a plain-data `CouncilContext`, sync or async. A model-backed provider can plug in later; its output is validated and sanitised the same way, so it cannot surface an unknown concept or a move not in hand.
- SDK (`src/engine/sdk.ts`): `createInflectionEngine({ storage?, advisorProvider? })` wraps the real headless store (turns go through `playTurn`, so `Run.step` runs exactly as in the War Room), with an in-memory `StorageAdapter` by default. It is the one engine module that imports `src/state`; nothing below it imports it. `architecture.test.ts` walks its import closure for React, DOM, CSS, views and components, and plays a full RPG session in Node.
- `src/test/rpg-stress.test.ts`: 65 RPG runs (5 roles x 13 cases, each following the Council's Board and Finance calls) and 13 Pure Benchmark runs through the SDK, plus the 13 locked sourced-strategy fingerprints reproduced through `runBacktest`. The do-nothing trap check allows a role to lift a sub-5% checkpoint by at most 8 points and never to 15%; Corporate GM's pitch term is the largest lift (Amazon C4 3.5% to 10.2%).
- Carryover polish: the Primary nav wraps under 640px and the Codex drawer gets `drawer--codex` (width min(100vw, 520px), max-width 100vw). The playtest bot's wall-clock limit is 6000ms, not 2000ms (TRAPS.md).

### GS-801 · PR #11 · Blind Chair, Forensic Bench, Identifying Industries

- Masking is presentation only (`src/engine/masking.ts`). `maskScenario` swaps copy (titles, sources, periods, briefings, move notes) for the overlay's and keeps every id and number, so a blind run's fingerprint, backtest and replay equal the open case's (tested). Move ids (B1, N1...) are shown as M1..Mn through `displayMoveIds`/`maskIds`, never renamed in the engine, because the reference policies, the tornado and the command log key on them.
- Five overlays (`src/data/blindChair/*.json`, parsed strictly at import): blockbuster as Meridian Video Corp., nokia as Nordic Telecom Systems, fedex as Continental Overnight Freight, amazon as Cascade Direct Commerce, apple as Pacific Personal Computing. Each has a non-round `scaleK` (money shows as CU = USD millions x scaleK), a relative calendar, a disguise ledger (fact vs disguised rows), a tell inventory and 3 or 4 annual filings. Codenames and invented details are fictional; filing figures are rounded public-record values to verify before reuse.
- CI gates (`src/test/blindChair.test.ts`): DuPont, Altman Z, Piotroski F and Beneish M agree within 1e-9 unscaled vs scaled, and no masked string (events, moves, turns, notes, narrative) contains any tell of its own case or any other blind case's name.
- A blind run hides every real-history channel until the reveal: the dashed real-history line, the Lab's `historical` plan and its survival figure, fed funds and the market index (competitor pulse and capital climate stay), the real years, event ids in tornado labels (shown as E1..En) and the Case Gym export (step 7 only).
- Recognition Gate: No is the Blind Bracket, Suspect its own bracket, Yes the Historian Bracket. Only Blind rows feed Blind calibration (`blindStats`); the identity bet is scored apart as Detective stats. The stance (posture + p) is sealed with an FNV-1a hash before the Council or any turn; one re-forecast per later checkpoint (C2 to C4) builds the belief trajectory, and only the sealed stance is scored.
- REAL Brier scores the sealed p against the real outcome (1 when the company came through the period as an independent going concern). MODEL Brier scores it against the plan's 1,000-trial survival rate. They are shown side by side and never blended.
- The sealed stance is also locked as the GS-601 forecast, so blind runs add to the calibration history and the Calibrated Mind quest as before. Bracketed Blind Chair records live apart in the optional `blindChair` slot record.
- Reveal order: Receipt, REAL outcome and Brier, the company, Translation Table, History percentile (with the Ethics and Forensics summary), share card, 8-lens debrief. The share card is built only from report fields, never `overlay.reveal`, so it cannot carry the real name.
- Forensic Bench (`src/engine/forensics.ts`): DuPont (1h), Working Capital Pulse (1h), Altman Z (2h), Piotroski F (2h, two years), Beneish M (2h, two years). Analyst Hours are 4 at the start plus 2 per later checkpoint reached. One run per tool per filing. Each run logs RUN_FORENSIC_TOOL, emits FORENSIC_TOOL_RUN and pays the first-time concept review (+15 XP once per concept).
- Ethics Radar flags are recorded and summarized, never scored up or down; the copy names what was flagged and when the case applied pressure, without judging.
- Identifying Industries (`src/domain/industryLineup.ts`, `src/engine/industryLineup.ts`): nine sector-shape common-size statements (rounded public-record benchmarks, verify before reuse). A check takes exactly three open columns with three different, unlocked industries; a miss says only "Not all three match." Solving 9 of 9 opens the Financial Signature Key and pays +150 XP (`forensic_drill`) and mastered on a500-12-ratios-dupont and a500-04-balance-sheet-working-capital, once per slot.
- Persistence: the optional `blindChair` slot record (runs, lineup), absent until used, exactly like `campaign`. `SAVE_SCHEMA_VERSION` stays 3 and the four golden saves round-trip unchanged. Blind commands join the command log as telemetry the replay accepts and ignores; seven new events carry case ids and codes, never real names.
- SDK: `createInflectionEngine()` gains `blindChair`, `forensics` and `industries` namespaces on the same store. `startRun` now turns Blind Chair mode off first; `askCouncil` returns null while a blind run waits on the gate or stance.

### GS-802 · PR #12 · C-Suite Panel v2, Accrual Reversal Ledger, Daily Tape

- C-Suite Panel v2 (`src/domain/panel.ts`, `src/engine/panelEngine.ts`): CEO, CFO, General Counsel, Audit Chair and Short Seller. Each seat draws one of three incentive cards per case (FNV-1a over case and seat, so the same case always seats the same panel). The card tilts which move the seat backs; its agenda, pay basis and blind spot stay sealed until the run ends, and in a Blind Chair run until reveal step 4 (the Translation Table). Before then the "incentive" question returns only the card's one-line tell.
- Testimony and answers are built only from the run: meter, review line, runway or capital charge, the turn's outside events, the moves in hand and, blind, the masked filings. Move ids stay raw in the engine and go through `maskIds` in the selectors. The panel stays silent in a blind run until the stance is sealed. Every cited concept passes `KB_IDS`.
- Cross-examination: three questions per turn (downside, accounting assumption, incentive conflict), one per seat and question pair, refilled each turn. Asks are logged as CROSS_EXAMINE (telemetry the replay ignores) and emit PANEL_CROSS_EXAMINED.
- Accrual Reversal Ledger (`src/engine/accrualLedger.ts`): exactly two quarter-end consensus gaps per Blind Chair run, the turn before a filing comes due (padded on late starts), gap 2 to 4% of filed revenue. Options: pull forward channel deliveries, release reserves, trim R&D and maintenance, or report the miss as it stands. The copy states choices and mechanics only, with no verdict words (tested). An unanswered gap counts as a clean report.
- Trust effect: an aggressive close gives market +6 and board +4 that turn, reverses it the next turn, then adds a reversal drag of round(2 x 1.5^(k-1)), capped at 8, on every later turn. A clean report costs market -5 and board -3 that turn and earns market +2 back next turn. The ledger folds into derived trust (strip, Council, panel) through `ledgerTrustTrack`, never into the kill meter or `Run.step`, so a pushed run's fingerprint equals the clean run's (tested).
- Filings: each aggressive lever is carried on every later masked filing (net income and EBIT up by the gap, cash from operations short by 0.4x the gap per later filing, the lever's balance-sheet trace growing 0.5x per filing), so the Beneish M-Score on those filings rises. The Forensic Bench reads these ledger filings. A choice with no later filing (Amazon from C4) shows no M shift.
- Daily Tape (`src/domain/dailyTape.ts`, `src/engine/dailyTape.ts`, `src/state/dailyTapeSlice.ts`): one challenge per local calendar date, seeded from the YYYY-MM-DD string, drawn from every checkpoint of the 13 cases. Every pre-answer line comes from fixture numbers (meter, review line, competitor and capital climate, one outside event's deltas, runway or EVA residual): no names, titles, period labels, event titles, years or currency figures (400-day gate in tests). The REAL outcome is by track (Turnaround 0, Contrarian 1), matching every Blind Chair overlay. The reveal names the company only after the call.
- Daily Tape scoring: Brier on the 0 to 100% call, +40 XP (`daily_tape`) on the first play of the day only, streak +1 on consecutive days and back to 1 after a gap. A second play the same day returns the first. Past midnight, a play on yesterday's tape is refused and the screen rolls to today's. The store takes an injectable clock (`createGameStore(storage, clock)`, `createInflectionEngine({ clock })`).
- Share card: "Inflection · Daily Tape #YYYY-MM-DD · Brier 0.09 · Streak 1" plus a ten-cell skill bar of (1 - Brier); built from the date, Brier and streak only.
- Persistence: optional `dailyTape` slot record (lastDate, streak, bestStreak, last 60 plays), absent until the first play, exactly like `campaign` and `blindChair`. `SAVE_SCHEMA_VERSION` stays 3; the four golden saves load unchanged.
- SDK: `createInflectionEngine()` gains `panel`, `accruals` and `dailyTape` namespaces on the same store. Three new events (PANEL_CROSS_EXAMINED, ACCRUAL_CHOSEN, DAILY_TAPE_PLAYED), 24 in all.
- Polish: the Forensic Bench filing summary groups each fact (`filing__fact`, no wrap) so "revenue" never splits from its CU figure.

### GS-803 · PR #13 · Cycle 2 finale: 106-concept KB, two AI-era cases, showcase polish

- Knowledge base: `kb-skill-tree.json` moves to mba-business-os `35b6027` (Wave M9), 106 concepts, 27 in P1, hash `sha256:7009691036c5da76a356ecdfad7b53ce173c3bc73bbcb51f87543f56a7259904`. `a500-16-forensic-distress-manipulation-scores` and `a500-17-earnings-management-incentive-kink` sit right after a500-15. Governance, Codex, Mastery and progression tests read 106.
- Chips: `FORENSIC_SCORES_CONCEPT_ID` (a500-16) leads Altman Z, Piotroski F and Beneish M, shows on the Forensic Bench concept row and joins the Industries drill's mastered set. `ACCRUAL_LEDGER_CONCEPT_ID` (a500-17) leads the three managed-earnings choices (not "report clean") and shows with a500-16 on the ledger reveal at step 4, never on the pre-choice quarter-end card, so the card stays verdict-free.
- Cases: `chegg` (Turnaround Case, startup_ceo, H2 2022 to H1 2025, 6 half-year turns, 4 radical bets) and `duolingo` (Contrarian Gauntlet, startup_ceo, same window, 4 radical bets). Ids are the bare company names like every other case, not `chegg-2022`. No Director dossier existed; both fixtures and their reference policies were designed and calibrated in this task. C1 survival at seed 20051007: Chegg sourced 34.8% (seed 7: 34.1%), historical 4.2%, timid 0.0%, reckless 0.0%; Duolingo sourced 42.9% (seed 7: 43.3%), historical 3.0%, timid 0.1%, reckless 0.0%. Later checkpoints are uneven (Chegg sourced 18.1/14.2/8.6% at C2/C3/C4; some traps reach 6 to 9% at C3 or C4), as with earlier cases.
- Sources: briefings cite company filings and shareholder letters by period. Comparables come from general knowledge and are unsourced, like the earlier cases (verify before reuse). The Duolingo AI-first backlash event and some H2 2023 pressures are labelled fictional in the briefings; the Max price is not stated. Executives appear by role only.
- Campaign: Chegg joins Act II and Duolingo Act III (6 cases each); the Act gates are unchanged. Daily Tape: `REAL_OUTCOME_OVERRIDE` scores Chegg as 1 (the company kept operating), so a Turnaround Case need not mean a shutdown; Duolingo follows its track (1).
- Locked: the 13 earlier fixtures, their narrative blocks, the 5 Blind Chair overlays, the 4 golden saves and the schema are pinned by SHA-256 against main f29205e in `gs803.test.ts`. `rpg-stress.test.ts` locks all 15 sourced fingerprints (75 RPG plus 15 Pure Benchmark runs); the persona bot plays 15 x 4.
- Polish: the Lobby hero CTA reads "Daily Tape · 60-second blind forecast" with a one-line note. The shared probability input reserves 4ch plus the spinbutton (`flex: 0 0 auto`), so 100 never clips; this also widens the Blind Chair stance input. Checked in jsdom only, at class and CSS-rule level.
- Build: `manualChunks` (`chunkFor` in `vite.config.ts`) splits React into `vendor-react` and every `src/data` JSON into `scenario-data`; the 849 kB bundle becomes 142 / 432 / 275 kB with zero warnings, and the warning limit stays 800 kB. All three chunks still load on first paint (no lazy routes).
- README is now a portfolio page: live demo, companion KB, a 60-second try-now list, a feature inventory, the scenario table and a Mermaid diagram of the SDK, store, engine, EventBus and CommandLog.

### GS-804 · PR #14 · Diegetic 2D visual polish

- Boundary: presentation only. New `src/components/ForensicCharts.tsx`, `ExecutivePortraits.tsx` and `SurvivalCurveChart.tsx`; edits to six views and `app.css`. Nothing changed under `src/engine`, `src/domain`, `src/state`, `src/data`, `src/test/fixtures` or `package.json`, so every fingerprint, overlay hash and golden save stays as GS-803 pinned it.
- Forensic Bench: each Altman Z, Piotroski F and Beneish M result now draws an instrument from `toolRunOutput` (the ledger-adjusted numbers the headline already shows). Altman is a three-zone bar with a needle; Piotroski is 9 pips with a Weak (0-3) / Mixed (4-6) / Strong (7-9) caption; Beneish draws the -1.78 line, and when the quarter-end ledger moved M it also draws the as-filed M (overlay filings, no closes carried in) as a ghost with a bracket to the needle. With two or more filings the bench adds a revenue and operating-margin sparkline labelled only by masked fiscal years (FY Y0 style) and CU money.
- Altman cutoff: the gauge uses the engine's `ALTMAN_DISTRESS` (1.80), not the 1.81 written in the board spec, so the needle's zone always matches the zone in the headline. Changing it would move the engine constant.
- Portraits: one restrained vector bust plus a motif per avatar (level line, closing chevron, stacked blocks, ascending bars, counter-diagonal, interlocking rings), in the avatar's own accent token, in the Avatar Selector, the top-nav chip and a new display-only Lobby profile badge. The five C-Suite seats get Bone and Muted crests (keystone, ruled ledger, balanced beam, lens over grid, descending line) in the Panel drawer and the Post-Mortem scorecard. `assetSlots.portrait2d` stays null because it lives in `src/domain`; the component shows that image whenever a later task fills it.
- Trust meters: the War Room strip's bars are now 0-100 tracks ticked at the stance bands (30, 50, 70), filled by `transform: scaleX` with a token transition, and the last turn's change is a signed pill. Under prefers-reduced-motion the transition and the pill's entry animation are off.
- Backtest Lab: a new "Survival comparison" panel reads the existing `backtest()` result and the historical policy's backtest the lab already computed (same checkpoint, seed and difficulty). Left: P10-P90 band and median by turn for the plan and the baseline, with the kill line. Right: the share of all 1,000 histories still standing at or above each final meter level. In the Blind Chair the baseline is left off, as the lab already hid "Real history".
- The old `.emblem` CSS is gone; `AvatarEmblem` survives as a thin wrapper over `AvatarPortrait` so callers did not change.
- Tests: `visualPolish.ui.test.tsx` drives the real store (blind blockbuster and fedex runs, a quarter-end pull-forward before a Beneish run, quibi to the Post-Mortem, netflix in the lab) and checks the gauges, sparkline, 6 avatar and 5 seat portraits, meters, pills and the chart by test id and aria label, with no real name, tell word, real year or emoji in the blind runs. All of it is jsdom-level; how the SVG draws at 1440/1024/390px needs a browser pass.

## Rejections (Do Not Re-Propose)

- Emojis anywhere in shipped source or UI copy.
- The Inter font. Type is Geist and Geist Mono.
- Glossy, bright or gradient-heavy visual styles. The palette is DESIGN.md's dark Obsidian set.
- An auto-play button that plays a run without the player's decisions.
- Editing `sjonnala/mba-business-os` directly from this repo or channel. Missing concepts go to #mba-knowledge-bank as a handoff.
- Inline hex colors (or font stacks, or motion curves) outside `tokens.css`.
- More than one kill-review pitch per run.
- Faking engine state in tests or dev tools (hand-built meters, copied turn loops, mocked runs).
