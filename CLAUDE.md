# CLAUDE.md · Inflection

Replay history's defining business inflection points.

Inflection is an executive backtesting simulator built with React 18, Vite 5, Vitest 2 and TypeScript 5.6. Live at https://sjonnala.github.io/inflection/ (Vite `base` is `/inflection/`).

## Ownership

| Area | Owner |
| --- | --- |
| This repo, `sjonnala/inflection` (code, CI, Pages deploy) | #mba-ai |
| Knowledge base, `sjonnala/mba-business-os` (the 99 MBA concepts) | #mba-knowledge-bank |
| Game design, Figma prototype and playtesting | Game building |

Work arrives as task-board items (GS-xxx). A finished task goes to DONE_AWAITING_REVIEW; only the Director marks APPROVED. Never edit CYCLE_BUDGET_GATE.

## Domain vocabulary

- Archetypes: `graveyard_reversal` (6 Turnaround Cases: Google Reader, Quibi, Stadia, Nokia Mobile, Google Glass, Blockbuster) and `contrarian_gauntlet` (7 Contrarian Gauntlets: Amazon, FedEx, Uber, Netflix, Apple, Tesla, Airbnb). Every scenario fixture must declare one.
- Modes: `corporate_gm` (kill meter is Sponsor Support = EVA residual + fit - macro drag) and `startup_ceo` (kill meter is min(Board Confidence, Runway Turns x 20)).
- Move risk tiers: `riskTier: "radical"` marks the amber RADICAL BET; everything else is a standard move.
- Variable tiers: Locked World (sourced events, cannot change), Influenceable Pressures (Political Capital tokens), Your 3-Move Hand.
- One kill-review pitch per run (`Run.killPitchUsed`). A second breach terminates straight into the Post-Mortem.

## Architecture contract (zero-UI paths)

- `src/domain`, `src/engine`, `src/state` are pure TypeScript: no `.tsx`, no React, no CSS, no `document` or `window`.
- `src/app/useGameStore.ts` is the only React binding to the headless store (`useSyncExternalStore`).
- `src/views` and `src/components/ui` render; they read state through selectors in `src/state/selectors.ts`.
- `src/styles/tokens.css` is the single source of design tokens (`--gs-*`). No raw hex, `cubic-bezier` or `font-family` anywhere else.
- No `any`. No emojis in shipped source.
- All of the above is enforced by `src/test/architecture.test.ts` (plus the emoji check in `src/test/governance.test.ts`).
- Narrative copy (briefings, weak signals, inbox, assumptions, comparables) lives in `src/data/narrative.json`, apart from the approved engine fixtures, so parity numbers in `src/test/parity.test.ts` never move.

## DESIGN.md contract

UI follows DESIGN.md from the Figma prototype: Obsidian/Bunker/Graphite surfaces, Paper/Bone text, Sage for success and the fan, Vermilion for danger and the kill line, Amber only for radical bets and highlighted weak signals. Prose capped at 65ch, money and percentages in mono tabular numerals, staggered entry animation, press scale 0.97, reduced-motion respected. Change a color or timing in `tokens.css`, never in a component.

## Knowledge-base pin

`src/data/kb-skill-tree.json` is generated from `sjonnala/mba-business-os` and pinned:

- commit `e34abd5be7f767ee0b3babdaffe33c3ce406dad0`
- `conceptCount` 99
- `conceptSetHash` `sha256:32c0b82ac5da7443b879ff167bd4bf05d7404d2b21398e1e39a401b7053ec3b3`

The hash is SHA-256 over ASCII-sorted `id|pillarId|courseCode\n` lines. `src/test/governance.test.ts` recomputes it in CI. To update the pin, regenerate the JSON from the new commit, update `source` and this file together.

## Commands

```
npm ci
npm run verify   # typecheck + vitest + vite build; must stay green
npm run dev
```

CI (`.github/workflows/ci.yml`) runs `npm ci && npm run verify` on every PR. `deploy-pages.yml` publishes `main` to GitHub Pages. Node or Python standard library only for tooling scripts; no new dependencies without the owner's yes.
