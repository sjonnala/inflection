# Traps

Real defects that cost fix rounds in PRs #1 to #4, plus the rule that keeps each one dead. Read before touching the area. Add an entry whenever a bug costs a review round.

## Unrounded runway float

- **What happened:** the War Room telemetry printed runway turns as a raw float (cash divided by burn), so values like 3.3333333 reached the screen. Fixed as GS-301 QA 1.
- **Rule:** round every telemetry number once, in `src/state/selectors.ts`, and render money and percentages in mono tabular numerals. Views never call `toFixed` or do arithmetic on meters.

## New run state leaked across runs

- **What happened:** New run, checkpoint and scenario switches kept pieces of the previous run (selected moves, tokens, consults, lab results), so a fresh run did not start clean. Fixed as GS-301 QA 2 with `freshRunState`.
- **Rule:** every run-scoped field is reset from `initialState` in `freshRunState`. A new run-scoped field must be added there, and `src/test/playtest-bot.test.ts` (state-reset fingerprint) must stay green: two fresh runs after a messy session serialize identically to a pristine store, dice included.

## Popover painted over by a sibling card

- **What happened:** PR #4 live browser QA, Netflix move N1: the Concept Reference Popover lived inside its move card, so the next card (N11) formed a later stacking context and painted over the popover's right ~44px. No z-index inside the card could fix it.
- **Rule:** an overlay that must escape its container is portaled into `document.body` with `position: fixed` and a `--z-*` layer token, positioned from the trigger's rect and clamped to the viewport (`ConceptPill`, GS-501).

## Monte Carlo worker cancellation race

- **What happened:** the Backtest Lab tornado created a new Web Worker per run. Repeated runs re-fetched the worker each time, and overlapping runs risked a reply landing on the wrong request or a worker left orphaned. Fixed as GS-301 QA 5.
- **Rule:** one reused worker per page (`src/state/tornadoClient.ts`). Every request carries an id and resolves only its own pending entry; a worker error falls back to the synchronous engine; the store ignores a new request while `lab.tornadoBusy` is set.

## Nested button

- **What happened:** move cards were `<button>` elements with concept-pill buttons inside them: invalid HTML, and a pill click could bubble into a move selection. Fixed as GS-301 QA 6.
- **Rule:** never nest interactive elements. Move cards are containers with one select control; pills sit beside it. Test that a pill click does not select the move (`playbook.ui.test.tsx`).

## Non-capture Escape handler

- **What happened:** an Escape handler in the bubble phase lets one press reach every open layer, so with a popover open inside the advisor drawer the drawer's window listener could close the whole drawer instead of just the popover. Fixed in GS-404.
- **Rule:** the innermost layer listens for Escape in the capture phase and stops propagation, so one press closes one layer. Outer layers (Drawer, Modal) stay bubble-phase.

## Concept ID drift

- **What happened:** concept IDs typed by hand or copied from older notes did not match `sjonnala/mba-business-os`, so pills and links pointed at concepts that do not exist. GS-301 pinned the skill tree with a SHA-256 concept-set hash.
- **Rule:** cite concepts only by IDs in `src/data/kb-skill-tree.json` (pinned at `30d36f3`, 104 concepts since GS-701). Fixtures are validated against `KB_IDS`; never invent an ID. A missing concept is a KB GAP handed to #mba-knowledge-bank.

## Role modifiers leaking into parity

- **What happened:** GS-701 added role modifiers to `Run`, `backtest`, the tornado and the Post-Mortem. A role reaching a parity check, a real-history reference line, or a cache key shared with no-role runs would silently move locked numbers.
- **Rule:** the role travels only as an explicit `RoleContext` argument (default `null`). Parity tests and `realHistoryLine` never pass one. Cache keys add a role suffix only when `roleKey` is non-empty. Keep the engine arithmetic identical when the modifier is 0. A running Run keeps the role it started with.

## Reading the save outside the active slot

- **What happened:** GS-702 moved runs, Lesson Cards, forecasts, drill counters and the profile from the top of the save into `save.slots[activeSlotId]`. Code that still read `save.runs` or `save.profile` compiled against nothing useful and showed another slot's data or none.
- **Rule:** read and write slot data only through `activeSlot(save)` and `updateActiveSlot(save, fn)` in `src/state/persistence.ts` (views use `src/state/progressionSelectors.ts`). Only the playbook and onboarding flags live at the top level. A new slot field needs a parser in `src/state/saveRecords.ts`, or import and migration will drop it.

## XP paid twice

- **What happened:** an XP award fired from a render path or from both `finishRun` and a rewind would pay the same run again.
- **Rule:** pay XP only in the store's `finishRun` and `reviewConcept`, through `src/state/progressionSlice.ts` (and, from GS-703, quest XP through `src/state/campaignSlice.ts`, keyed per scenario and quest), which checks the run's award key and the concept's first-review flag. Never emit XP_EARNED or LEVEL_UP anywhere else.

## A required slot field breaks the golden saves

- **What happened:** GS-703 needed per-slot campaign state. Adding it as a required `SlotData` field would have made `emptySlot` and every parsed v3 slot gain a key, so `save-v3.json` would no longer round-trip and the empty-slot checks in `saves.test.ts` would fail.
- **Rule:** a new slot field that does not need a schema bump is optional, left out of `emptySlot`, and set by `slotOf` only when the stored record has it (`campaign` is the pattern). Read it through a default (`slotCampaign`). Anything that changes existing fields still needs a new schema version and a new golden save.

## Wall-clock limits tuned on a fast laptop

- **What happened:** the playtest smoke bot asserted its 52 full store runs finish in under 2000ms. On the shared GitHub runner during GS-703 CI the same loop ran past 2s with no regression in the code, and the build went red on timing alone.
- **Rule:** a wall-clock assertion is a smoke alarm for a runaway loop, not a benchmark. Give it about 3x headroom over the slowest CI run you have seen (the bot is now under 6000ms, GS-704) and never tighten it to what a local machine does. Real performance budgets belong in the Lab (`elapsedMs`) or a dedicated perf check, not in the correctness suite.

## Stakeholders feeding back into the engine

- **What happened:** GS-704 added stakeholder trust. Storing trust on the Run, or letting it adjust odds, would move the locked Monte Carlo fingerprints and break replay.
- **Rule:** trust is derived, never stored: `src/engine/stakeholders.ts` folds it from the Run's scenario, checkpoint, role context and turn records. Nothing in `Run.step`, `backtest` or the tornado reads it. STAKEHOLDER_SHIFT is emitted in `resolveTurn` before `finishRun`, so it always lands before RUN_COMPLETED. Council concept IDs go through `KB_IDS` (`sanitizeBrief`) before any view sees them.

## Ids and side channels that leak a disguised case

- **What happened:** GS-801 masked every title, but the fixtures' event ids (`L-iphone`, `L-app-store`, `L-back-in-black`) and move-id prefixes still name the company, and the real-history line, the Lab's `historical` plan and the fed funds rate date it.
- **Rule:** never rename ids in the engine (fingerprints, policies and replay key on them). Show ids only through `src/state/blindSelectors.ts` (`moveLabel`, `maskIds`, `tornadoView`), and gate every real-history channel on `identityHidden(s)`. When a new view shows an id, a date or a real-history figure, route it through those helpers and extend `blindChair.ui.test.tsx`.

## Wall-clock dates in the store

- **What happened:** GS-802's Daily Tape is keyed on the local calendar date. Reading `new Date()` inside actions or selectors made the tape depend on when a test ran, and a tab left open past midnight would have scored a call against yesterday's tape.
- **Rule:** the store reads time only through its injectable clock (`createGameStore(storage, clock)`, `createInflectionEngine({ clock })`) and keeps the shown day in `dailyDate`. Selectors read `dailyDate`, never the clock. A play whose `dailyDate` is not today is refused and rolled to today's tape. Tests pass a fixed clock.

## Side systems that move trust but must not move the run

- **What happened:** GS-802's quarter-end closes needed to change trust and the filings. Adding them as `Run.step` deltas or fixture edits would have moved the locked fingerprints and the blind run's parity with its open case.
- **Rule:** fold anything new into derived views: trust through `ledgerTrustTrack`, filings through `ledgerFilingsOf(s)`. Every view that shows trust in a blind run (strip, Council, panel) reads the ledger track, and the bench reads the ledger filings. The test "fingerprint matches a clean run bit for bit" in `panelAndDaily.test.ts` guards it.


## Case counts hard-coded across the suite

- **What happened:** GS-803 added two cases and 20 tests in 10 files failed on literal 13s (track pill labels, result counts, Act counters, the Dev Jump Bar, the Daily Tape pool, the stress and persona bots).
- **Rule:** a new case touches `campaign`, `domain`, `wave4`, `ui`, `studio.ui`, `campaign.ui`, `panelAndDaily`, `playtest-bot`, `rpg-stress` (add its LOCKED fingerprint) and `stakeholders` tests. Grep `src/test` for the old count before running the suite, and add the case to an Act in `src/domain/campaign.ts`, or the Acts no longer cover the library.

## Short tells match inside ordinary words

- **What happened:** GS-805's Chegg dossier said "sign-ups", and the cross-case gate flagged it because `findLeaks` is whole-word and the hyphen makes "UPS" (a FedEx tell) a word. The same gate reads "#2026" in a Daily Tape sample as a hex color, and words like "federal", "jobs", "prime" or "windows" hit other overlays' tells.
- **Rule:** run every new overlay and sample string against the union of every registry name and every overlay's `tellInventory` (`ALL_TELLS` in `blindPack2AndCohort.test.ts`), not only its own tells. Reword rather than widen an exception, and build a "#" plus digits literal from a constant so the hex gate never sees it.

## Launching a ?blind= link twice

- **What happened:** an invite opens its dossier from an effect on mount; React StrictMode runs effects twice and a remount runs them again, which would reopen the dossier over a run already in progress.
- **Rule:** `useBlindLinkLaunch` in `src/app/App.tsx` launches once per store (a WeakSet of store actions). Resolve links only through `resolveBlindLink`, which accepts a codename slug and never a real case id, so a URL can never carry the company.
