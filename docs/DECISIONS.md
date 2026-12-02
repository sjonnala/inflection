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

## Rejections (Do Not Re-Propose)

- Emojis anywhere in shipped source or UI copy.
- The Inter font. Type is Geist and Geist Mono.
- Glossy, bright or gradient-heavy visual styles. The palette is DESIGN.md's dark Obsidian set.
- An auto-play button that plays a run without the player's decisions.
- Editing `sjonnala/mba-business-os` directly from this repo or channel. Missing concepts go to #mba-knowledge-bank as a handoff.
- Inline hex colors (or font stacks, or motion curves) outside `tokens.css`.
- More than one kill-review pitch per run.
- Faking engine state in tests or dev tools (hand-built meters, copied turn loops, mocked runs).
