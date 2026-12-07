# Inflection

Replay history's defining business inflection points.

Inflection is an executive backtesting simulator. You take the chair at a real company's turning point, play the period with only what was knowable then, and backtest your plan across 1,000 simulated histories.

- **Live demo:** https://sjonnala.github.io/inflection/
- **Companion knowledge base:** [MBA Business OS](https://sjonnala.github.io/mba-business-os/), 106 concepts that every move, drill and Codex entry links into.

## Try it in 60 seconds

1. **Daily Tape:** press *Daily Tape · 60-second blind forecast* on the Lobby. You get one masked checkpoint and one weak signal, you seal a probability, and a REAL Brier score tells you how calibrated you were. One tape per day, with a streak.
2. **Blind Chair and the Forensic Bench:** turn on *Blind Chair* in the Archive, pick one of 15 disguised dossiers (all 15 cases are BLIND-READY) and say whether you recognise it. Then spend Analyst Hours on Altman Z, Piotroski F and Beneish M before you commit. The company is revealed only at the end.
3. **Send a classmate the same blind case:** press *Copy blind invite link* on a dossier (or on the reveal). The link names only the codename, for example [https://sjonnala.github.io/inflection/?blind=summit-study-systems](https://sjonnala.github.io/inflection/?blind=summit-study-systems), and opens straight into that disguised case; add `&role=turnaround_cfo` to preselect a role.
4. **Classroom Cohort Compare:** press *Cohort Compare* on the Lobby, the reveal or the Daily Tape, paste two or more share cards (or press *Load sample 4-student classroom cohort*) and see a live leaderboard ranked by REAL Brier, with the cohort mean and spread. *Download CSV* exports it for a gradebook (RFC 4180, formula-safe). No server: everything stays in the browser.
5. **Professor Pilot Kit:** in a blind run, *Print student handout* (after the stance is sealed) prints a spoiler-free sheet with the codename, the CU filings table, the move ids and four discussion questions. On the reveal, *Print faculty debrief* opens at step 4 and prints the real identity, outcome, sealed incentive cards, Altman Z / Piotroski F / Beneish M, the REAL Brier and the cited KB concepts.
6. **Identifying Industries drill:** press *Forensic Drill* in the top bar and match nine unlabelled common-size statements to their industries (+150 XP the first time you clear it).

## What's inside

| | |
| --- | --- |
| Cases | 15 playable: 7 Turnaround Cases and 8 Contrarian Gauntlets, from FedEx 1973 to Duolingo 2025 |
| Knowledge base | 106 MBA concepts, pinned to mba-business-os `35b6027` by a SHA-256 concept-set hash that CI recomputes |
| Executive profile | 5 Roles, 6 Avatars, RPG mode with bounded modifiers or Pure Benchmark with exact historical parity |
| Campaign | Acts I to III, a Board Legend Capstone, 3 quests per run, the Framework Codex and per-slot Free Play |
| Boardroom | Four stakeholders with derived trust, a three-memo Council, the C-Suite Panel v2 with sealed incentive cards |
| Forensics | Blind Chair with 15 of 15 cases BLIND-READY, the Forensic Bench, the Accrual Reversal Ledger, REAL vs MODEL Brier |
| Classroom | Spoiler-free `?blind=<codename>` invite links, a static Cohort Compare leaderboard with CSV export, and a printable Student Handout and Faculty Debrief |
| Persistence | 3 save slots with versioned schemas, golden-save migration tests and portable JSON export |
| Proof | 920+ Vitest tests, 15 locked Monte Carlo fingerprints, a 15 x 4 persona playtest bot and a 90-run Node stress bot through the headless SDK |

## Scenarios

| Track | Scenario | Mode | Turns |
| --- | --- | --- | --- |
| Turnaround Cases | Google Reader (2005–2013) | Corporate GM | 16 half-years |
| Turnaround Cases | Quibi 2020 (2019–2020) | Startup CEO | 6 |
| Turnaround Cases | Google Stadia (2019–2023) | Corporate GM | 8 half-years |
| Turnaround Cases | Nokia Mobile (2007–2013) | Corporate GM | 12 half-years |
| Turnaround Cases | Google Glass (2012–2015) | Corporate GM | 7 half-years |
| Turnaround Cases | Blockbuster (2000–2010) | Startup CEO | 10 |
| Turnaround Cases | Chegg (2022–2025): AI Disruption | Startup CEO | 6 half-years |
| Contrarian Gauntlets | Amazon (1999–2002) | Startup CEO | 8 |
| Contrarian Gauntlets | FedEx (1973–1976) | Startup CEO | 7 |
| Contrarian Gauntlets | Uber (2014–2019) | Startup CEO | 10 half-years |
| Contrarian Gauntlets | Netflix (2011–2014) | Startup CEO | 8 half-years |
| Contrarian Gauntlets | Apple (1997–2001) | Startup CEO | 8 half-years |
| Contrarian Gauntlets | Tesla (2008–2013) | Startup CEO | 10 half-years |
| Contrarian Gauntlets | Airbnb (2020–2021) | Startup CEO | 8 quarters |
| Contrarian Gauntlets | Duolingo (2022–2025): AI-First Platform | Startup CEO | 6 half-years |

Briefings use only what was public at each date, with sources listed per turn. Invented pressures and in-game details are labelled as fiction, and real executives appear by role only.

Engine numbers are locked at seed 20051007, checkpoint C1, 1,000 trials. Disciplined (sourced-strategy) survival is Reader 38.4%, Quibi 21.3%, Amazon 31.9%, FedEx 25.4%, Uber 35.8%, Stadia 39.9%, Netflix 37.8%, Apple 36.5%, Nokia 35.1%, Glass 36.3%, Blockbuster 35.4%, Tesla 40.1%, Airbnb 42.0%, Chegg 34.8% and Duolingo 42.9%. Historical and trap plays stay under 5%. Fingerprints are pinned in `src/test/parity.test.ts`, `gs303.test.ts`, `wave4.test.ts` and `gs803.test.ts`.

## Architecture

The engine is pure TypeScript with no React, DOM or CSS. A headless store sits on top, and React is one thin binding. The same engine runs in the browser, in the tornado Web Worker and in Node.

```mermaid
flowchart LR
  subgraph Hosts
    UI["React views<br/>(useSyncExternalStore)"]
    Node["Node hosts<br/>stress bot, tests"]
  end
  SDK["createInflectionEngine<br/>(src/engine/sdk.ts)"]
  Store["Headless store<br/>(src/state)"]
  subgraph Engine["Pure engine (src/engine)"]
    Run["Run.step + backtest<br/>1,000 seeded histories"]
    Brier["Blind scoring<br/>REAL vs MODEL Brier"]
    Panel["C-Suite Panel v2"]
    Ledger["Accrual Reversal Ledger"]
    Tape["Daily Tape"]
    Bench["Forensic Bench"]
  end
  Bus["EventBus<br/>(typed events)"]
  Log["CommandLog<br/>(replayable)"]
  Data[("Scenario JSON<br/>narrative.json<br/>kb-skill-tree.json")]
  UI --> Store
  Node --> SDK --> Store
  Store --> Run & Brier & Panel & Ledger & Tape & Bench
  Store -. emits .-> Bus
  Store -. records .-> Log
  Data --> Store
```

```
src/domain           types, JSON-schema validator, knowledge-base lookups (pure TS)
src/engine           PRNG, Run aggregate, backtest, tornado, forensics, panel, ledger, Daily Tape, SDK (pure TS)
src/state            headless store, slices, selectors, persistence and save migration (no React)
src/app              React binding (useSyncExternalStore) and the App shell
src/views            Lobby, War Room, Blind Chair, Daily Tape, Backtest Lab, Post-Mortem and drawers
src/components/ui    buttons, badges, concept pills, overlays, SVG charts
src/styles           tokens.css (every color, font and motion value) and app.css (var() only)
```

The EventBus and CommandLog are observations only: the store emits and records, and the engine never reads them back, so a run replays to the same fingerprint. `src/test/architecture.test.ts` and `src/test/governance.test.ts` enforce the contract: no React in the pure layers, no raw hex outside `tokens.css`, no `any`, no emojis and no source file over 800 lines.

The production build splits into three chunks, all under 800 kB: `vendor-react`, `scenario-data` (every fixture and the narrative) and the app.

## Run it locally

```
npm ci
npm run dev       # then open http://localhost:5173/inflection/
npm run verify    # typecheck + tests + production build
```

Add `?dev=1` to the URL to show the Dev Jump Bar. It jumps any scenario to Turn 1, a checkpoint, the Post-Mortem or the Backtest Lab by playing its reference plan through the real engine, and copies a JSON bug snapshot.

To add a scenario, put a validated JSON fixture in `src/data/`, add one import in `src/data/registry.ts`, one row in `src/data/registry.json` and its briefings, weak signals, inbox items, move assumptions and comparables in `src/data/narrative.json`. Fixtures stay pure engine data, and no screen changes are needed. The full routine is in `docs/routines/add-scenario.md`.

Repo memory for contributors and agents lives in `CLAUDE.md` (a short menu) and `docs/` (decisions, traps, routines).

## Deploy

`.github/workflows/ci.yml` runs `npm ci && npm run verify` on every pull request. `.github/workflows/deploy-pages.yml` builds and publishes `main` to GitHub Pages.
