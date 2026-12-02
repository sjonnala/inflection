import { useContext, useEffect, useRef, useState } from "react";
import pkg from "../../package.json";
import { StoreContext, useGameState } from "../app/useGameStore";
import { Button } from "../components/ui/Button";
import { bugSnapshot, DEV_SCENARIOS, devJump, JUMP_TARGETS, type JumpResult, type JumpTarget } from "../state/playDriver";

type CopyState = "idle" | "copied" | "failed";

/**
 * GS-501 playtest tool, mounted only when the URL carries ?dev=1 (see App). Jumps step the real engine with the
 * scenario's reference plan through the store, so every jumped state is a genuine run. Collapsed by default.
 */
export function DevJumpBar() {
  const store = useContext(StoreContext);
  const s = useGameState();
  const [open, setOpen] = useState(false);
  const [scenarioId, setScenarioId] = useState<string>(DEV_SCENARIOS[0]?.id ?? "");
  const [target, setTarget] = useState<JumpTarget>("turn1");
  const [last, setLast] = useState<JumpResult | null>(null);
  const [copy, setCopy] = useState<CopyState>("idle");
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);

  const jump = (): void => setLast(devJump(store, scenarioId, target));

  const copySnapshot = async (): Promise<void> => {
    const payload = bugSnapshot(s, {
      appVersion: pkg.version,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      url: window.location.href,
    });
    const text = JSON.stringify(payload, null, 2);
    let state: CopyState = "failed";
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        state = "copied";
      }
    } catch {
      state = "failed";
    }
    setCopy(state);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopy("idle"), 1800);
  };

  return (
    <aside className="devbar" aria-label="Dev Jump Bar" data-testid="dev-jump-bar">
      <button type="button" className="devbar__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid="dev-toggle">
        {open ? "Hide dev tools" : "Dev tools"}
      </button>
      {open && (
        <div className="devbar__body">
          <label className="devbar__field">
            <span className="eyebrow">Scenario</span>
            <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)} data-testid="dev-scenario">
              {DEV_SCENARIOS.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
            </select>
          </label>
          <label className="devbar__field">
            <span className="eyebrow">Jump to</span>
            <select value={target} onChange={(e) => setTarget(e.target.value as JumpTarget)} data-testid="dev-target">
              {JUMP_TARGETS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
          <div className="row">
            <Button size="sm" onClick={jump} data-testid="dev-jump">Jump</Button>
            <Button size="sm" variant="ghost" onClick={() => void copySnapshot()} data-testid="dev-copy">Copy Bug Snapshot</Button>
            {copy !== "idle" && <span className="eyebrow" role="status" data-testid="dev-copy-state">{copy === "copied" ? "Copied" : "Copy failed"}</span>}
          </div>
          {last && (
            <span className="eyebrow num" data-testid="dev-last-jump">
              {last.scenarioId} · {last.policyName} · turn {last.turn}{last.reached ? "" : " · run ended before target"}
            </span>
          )}
        </div>
      )}
    </aside>
  );
}
