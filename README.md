# Inflection

Replay history's defining business inflection points.

Inflection is an executive backtesting simulator. You take the chair at a real company's turning point, play the period with only what was knowable then, and backtest your plan across 1,000 simulated histories.

Live site (once GitHub Pages is enabled): https://sjonnala.github.io/inflection/

## Scenarios

| Track | Scenario | Mode | Status |
| --- | --- | --- | --- |
| Turnaround Cases | Google Reader (2005–2013) | Corporate GM | Playable |
| Turnaround Cases | Quibi 2020 | Startup CEO | Playable |
| Turnaround Cases | Google Stadia (2019–2023) | Corporate GM | Playable |
| Contrarian Gauntlets | Amazon (1999–2002) | Startup CEO | Playable |
| Contrarian Gauntlets | FedEx (1973–1976) | Startup CEO | Playable |
| Contrarian Gauntlets | Uber (2014–2019) | Startup CEO | Playable |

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

Engine numbers reproduce the Director-approved dossiers exactly (seed 20051007, checkpoint C1, 1,000 trials): Reader 0.0% / 38.4%, Quibi 3.8% / 21.3%, Amazon disciplined radical 31.9%, FedEx disciplined radical 25.4%.

## Deploy

`.github/workflows/deploy-pages.yml` builds and deploys on every push to `main`. Enable it once in the repository: Settings → Pages → Source: GitHub Actions.
