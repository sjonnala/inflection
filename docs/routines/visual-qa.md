# Routine: visual QA

Run after any UI change, in a real browser, before handing back for the Director's browser critique.

1. `npm run build && npm run preview`, or the PR's deployed page. Open `/inflection/?dev=1` to use the Dev Jump Bar.
2. Jump to Turn 1, C2 and C4 on at least one Turnaround Case and one Contrarian Gauntlet, then to Post-Mortem and Backtest Lab.
3. Console: zero errors and warnings. Network: zero 4xx or 5xx.
4. Widths 1440, 1024 and 390: no horizontal page scroll, prose capped at 65ch, nothing clipped at the right edge.
5. Overlays: open a concept popover on a left-column move card and on one near the right and bottom edges; it sits above every card, the telemetry bar and the advisor drawer, stays inside the viewport, follows the pill on scroll, and closes on Escape (innermost layer first) and on an outside click.
6. Palette and motion match DESIGN.md: Amber only on radical bets and highlighted weak signals, Vermilion only for danger and the kill line. Press scale 0.97; with reduced motion on, nothing animates.
7. Keyboard: every control reachable by Tab with a visible focus ring; no nested interactive elements.
8. Without `?dev=1` the Dev Jump Bar is absent.
9. Use Copy Bug Snapshot for any defect and paste the JSON into the report with a screenshot.
