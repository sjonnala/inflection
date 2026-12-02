# Routine: add a scenario

Use for a new case or a recalibration. Fixtures come from a Director-approved dossier; you copy, you do not design.

1. Get the approved dossier and proof (Drive) with its fixture JSON, reference policies and pinned survival numbers and fingerprints (seed 20051007, C1, 1,000 trials).
2. Drop the fixture in `src/data/<id>.json`. It is pure engine data: no narrative fields. It must declare `archetype` (`graveyard_reversal` or `contrarian_gauntlet`) and `mode` (`corporate_gm` or `startup_ceo`).
3. Check every concept ID against `src/data/kb-skill-tree.json`. A missing concept is a KB GAP for #mba-knowledge-bank, never an invented ID.
4. Add one import and one `FIXTURES` entry in `src/data/registry.ts`, and one row in `src/data/registry.json` (name, years, era, format, lesson, `playable: true`).
5. Add the narrative block (briefings, weak signals, inbox crises, move assumptions, comparables with sources) under `scenarios.<id>` in `src/data/narrative.json`.
6. Add the reference policies (`historical`, `sourcedStrategy`, plus `timid`, `reckless` or `doNothing` where the dossier has them) to `src/engine/policies.ts`, copied unchanged.
7. Add parity tests: schema and semantic checks, 100% KB IDs, narrative coverage, survival and fingerprint for each reference policy. Existing fingerprints must not move.
8. Update the README scenario table and counts; update counts asserted in tests (Lobby, playtest bot `PLAYABLE`).
9. Run `npm run verify`. The playtest bot now plays the new case under all 4 personas; it must stay under 2s.
10. Confirm no other fixture changed: `git diff --stat src/data/` lists only your files.
