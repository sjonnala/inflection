# Inflection

Replay history's defining business inflection points.

Inflection is an executive backtesting simulator. You take the chair at a real company's turning point, play the period with only what was knowable then, and backtest your plan across 1,000 simulated histories.

Live site (once GitHub Pages is enabled): https://sjonnala.github.io/inflection/

## Scenarios

Thirteen playable cases: 6 Turnaround Cases and 7 Contrarian Gauntlets. The Lobby filters them by track and by a search over names, years, eras and lessons.

| Track | Scenario | Mode | Turns | Status |
| --- | --- | --- | --- | --- |
| Turnaround Cases | Google Reader (2005–2013) | Corporate GM | 16 half-years | Playable |
| Turnaround Cases | Quibi 2020 (2019–2020) | Startup CEO | 6 | Playable |
| Turnaround Cases | Google Stadia (2019–2023) | Corporate GM | 8 half-years | Playable |
| Turnaround Cases | Nokia Mobile (2007–2013) | Corporate GM | 12 half-years | Playable |
| Turnaround Cases | Google Glass (2012–2015) | Corporate GM | 7 half-years | Playable |
| Turnaround Cases | Blockbuster (2000–2010) | Startup CEO | 10 | Playable |
| Contrarian Gauntlets | Amazon (1999–2002) | Startup CEO | 8 | Playable |
| Contrarian Gauntlets | FedEx (1973–1976) | Startup CEO | 7 | Playable |
| Contrarian Gauntlets | Uber (2014–2019) | Startup CEO | 10 half-years | Playable |
| Contrarian Gauntlets | Netflix (2011–2014) | Startup CEO | 8 half-years | Playable |
| Contrarian Gauntlets | Apple (1997–2001) | Startup CEO | 8 half-years | Playable |
| Contrarian Gauntlets | Tesla (2008–2013) | Startup CEO | 10 half-years | Playable |
| Contrarian Gauntlets | Airbnb (2020–2021) | Startup CEO | 8 quarters | Playable |

To add a scenario, drop a validated JSON fixture in `src/data/`, add one import in `src/data/registry.ts`, one row in `src/data/registry.json` and its briefings, weak signals, inbox crises, move assumptions and comparables in `src/data/narrative.json` (fixtures stay pure engine data). No screen changes are needed.

## Architecture

```
src/domain   types, JSON-schema validator, knowledge-bank lookups (pure TS)
src/engine   PRNG, Run aggregate, backtest, tornado (+ Web Worker), advisors, post-mortem, Case Gym exporter (pure TS)
src/state    headless store, selectors, persistence, tornado client (no React)
src/app      React bindings (useSyncExternalStore) and App shell
src/views    Lobby, War Room, Advisor drawer, Resolution, Backtest Lab, Kill review
src/components/ui   Buttons, badges, concept pills, overlays, SVG charts
src/styles   tokens.css (every color, font and motion value) + app.css (var() only)
```

The UX/Design Flexibility Contract is enforced by `src/test/architecture.test.ts`: no React, DOM or CSS in `domain`, `engine` or `state`; no hex colors outside `tokens.css`; no `any`.

## Commands

```
npm ci
npm run dev       # local dev server
npm run verify    # typecheck + tests + production build
```

Add `?dev=1` to the URL (for example http://localhost:5173/inflection/?dev=1) to show the Dev Jump Bar: jump any scenario to Turn 1, a checkpoint, the Post-Mortem or the Backtest Lab by playing its reference plan through the real engine, and copy a JSON bug snapshot. It is absent without the flag.

Repo memory for contributors and agents lives in `CLAUDE.md` (a short menu) and `docs/` (decisions, traps, routines).

Engine numbers reproduce the Director-approved dossiers exactly (seed 20051007, checkpoint C1, 1,000 trials). Sourced-strategy survival: Reader 38.4%, Quibi 21.3%, Amazon 31.9%, FedEx 25.4%, Uber 35.8%, Stadia 39.9%, Netflix 37.8%, Apple 36.5%, Nokia 35.1%, Glass 36.3%, Blockbuster 35.4%, Tesla 40.1%, Airbnb 42.0%. Fingerprints are pinned in `src/test/parity.test.ts`, `src/test/gs303.test.ts` and `src/test/wave4.test.ts`.

## Deploy

`.github/workflows/deploy-pages.yml` builds and deploys on every push to `main`. Enable it once in the repository: Settings → Pages → Source: GitHub Actions.
