// UX/Design Flexibility Contract, enforced: pure domain/engine/state, tokens-only styling, no `any`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
function files(dir: string, exts: readonly string[]): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p, exts);
    return exts.some((e) => p.endsWith(e)) ? [p] : [];
  });
}
const code = (dir: string) => files(join(SRC, dir), [".ts", ".tsx"]).filter((f) => !f.includes(".test."));
const rel = (f: string) => relative(SRC, f);

describe.each(["domain", "engine", "state"])("src/%s stays headless", (dir) => {
  it("has no .tsx files", () => {
    expect(code(dir).filter((f) => f.endsWith(".tsx")).map(rel)).toEqual([]);
  });
  it("imports no React, ReactDOM or CSS", () => {
    const bad = code(dir).filter((f) => /from\s+["'](react|react-dom)[^"']*["']|import\s+["'][^"']+\.css["']/.test(readFileSync(f, "utf8")));
    expect(bad.map(rel)).toEqual([]);
  });
  it("touches no DOM globals", () => {
    const bad = code(dir).filter((f) => /\b(document|window)\./.test(readFileSync(f, "utf8")));
    expect(bad.map(rel)).toEqual([]);
  });
});

describe("design tokens", () => {
  const HEX = /#[0-9a-fA-F]{3,8}\b/;
  it("keeps every hex color in src/styles/tokens.css", () => {
    const bad = files(SRC, [".ts", ".tsx", ".css"]).filter((f) => !f.endsWith("tokens.css") && !f.includes(".test.") && HEX.test(readFileSync(f, "utf8")));
    expect(bad.map(rel)).toEqual([]);
  });
  it("declares fonts and motion only in tokens.css", () => {
    const bad = files(SRC, [".css", ".tsx"]).filter((f) => !f.endsWith("tokens.css") && /cubic-bezier\(|font-family:\s*["']?[A-Z]/.test(readFileSync(f, "utf8")));
    expect(bad.map(rel)).toEqual([]);
  });
  it("defines the DESIGN.md palette and motion tokens", () => {
    const t = readFileSync(join(SRC, "styles", "tokens.css"), "utf8");
    for (const hex of ["#0F1115", "#161920", "#1D212B", "#F3F1EC", "#ECEAE4", "#8E95A2", "#C84B31", "#4E9A76", "#C99A3E", "#646C7A"]) expect(t).toContain(hex);
    expect(t).toContain("rgba(15, 17, 21, 0.64)");
    expect(t).toContain("cubic-bezier(0.23, 1, 0.32, 1)");
    expect(t).toContain("prefers-reduced-motion");
    expect(t).not.toMatch(/#000000|Inter\b/);
  });
  it("never animates from scale(0)", () => {
    const css = files(SRC, [".css"]).map((f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")).join("\n");
    expect(css).not.toMatch(/scale\(0\)/);
  });
});

describe("type safety", () => {
  it("uses no `any`", () => {
    const bad = files(SRC, [".ts", ".tsx"]).filter((f) => !f.endsWith("architecture.test.ts") && /(:\s*any\b|as\s+any\b|<any>|any\[\])/.test(readFileSync(f, "utf8")));
    expect(bad.map(rel)).toEqual([]);
  });
});

describe("file-size guardrail (GS-501)", () => {
  const MAX_LINES = 800;
  const sources = files(SRC, [".ts", ".tsx"]).filter((f) => !rel(f).startsWith(`data${sep}`) && !rel(f).startsWith("data/"));
  it("checks every .ts and .tsx file under src/ except src/data/", () => {
    expect(sources.length).toBeGreaterThan(40);
    expect(sources.some((f) => rel(f).startsWith("data"))).toBe(false);
  });
  it(`keeps every source file at or under ${MAX_LINES} lines (split the file, do not raise the cap)`, () => {
    const lines = (f: string): number => readFileSync(f, "utf8").split("\n").length - (readFileSync(f, "utf8").endsWith("\n") ? 1 : 0);
    const over = sources.filter((f) => lines(f) > MAX_LINES).map((f) => `${rel(f)}: ${lines(f)} lines`);
    expect(over).toEqual([]);
  });
});

describe("headless SDK (GS-704)", () => {
  /** Every src/ module sdk.ts reaches through relative imports, followed transitively. */
  function closure(entry: string): string[] {
    const seen = new Set<string>();
    const visit = (file: string): void => {
      if (seen.has(file)) return;
      seen.add(file);
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/from\s+["'](\.{1,2}\/[^"']+)["']|import\s+["'](\.{1,2}\/[^"']+)["']/g)) {
        const spec = m[1] ?? m[2];
        const base = join(file, "..", spec);
        const hit = [`${base}.ts`, `${base}.tsx`, base, join(base, "index.ts")].find((p) => { try { return statSync(p).isFile(); } catch { return false; } });
        if (hit && (hit.endsWith(".ts") || hit.endsWith(".tsx"))) visit(hit);
      }
    };
    visit(entry);
    return [...seen];
  }
  it("reaches no React, ReactDOM, CSS, .tsx, view, component or DOM global, directly or transitively", () => {
    const reach = closure(join(SRC, "engine", "sdk.ts"));
    expect(reach.length).toBeGreaterThan(10);
    const bad = reach.filter((f) => {
      const text = readFileSync(f, "utf8");
      return f.endsWith(".tsx") || /from\s+["'](react|react-dom)[^"']*["']|import\s+["'][^"']+\.css["']/.test(text) || /\b(document|window)\./.test(text)
        || /[\\/](views|components|app)[\\/]/.test(rel(f));
    });
    expect(bad.map(rel)).toEqual([]);
  });
  it("runs a full multi-turn RPG session in Node with no browser globals", async () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");
    const { createInflectionEngine } = await import("../engine/sdk");
    const eng = createInflectionEngine();
    eng.selectRole("product_founder");
    eng.startRun({ scenarioId: "airbnb" });
    let turns = 0;
    while (!eng.getRun()?.finished && turns < 30) {
      const brief = eng.askCouncil();
      eng.commitTurn({ moves: brief?.memos[2].recommendedMoveId ? [brief.memos[2].recommendedMoveId] : [] });
      turns++;
    }
    expect(eng.getRun()?.finished).toBe(true);
    expect(eng.getRun()?.turns.length).toBeGreaterThan(1);
    expect(eng.getStakeholders()).toHaveLength(4);
    expect(eng.replayCommands()?.matches).toBe(true);
  });
  it("reaches the GS-805 cohort parser and ?blind= resolver through the SDK, both UI-free, and runs them in Node", async () => {
    const reach = closure(join(SRC, "engine", "sdk.ts")).map(rel);
    for (const f of [join("domain", "cohortCompare.ts"), join("domain", "blindLink.ts")]) {
      expect(reach).toContain(f);
      expect(readFileSync(join(SRC, f), "utf8")).not.toMatch(/from\s+["'](react|react-dom)[^"']*["']|\b(document|window|navigator|localStorage)\./);
    }
    const { createInflectionEngine } = await import("../engine/sdk");
    const eng = createInflectionEngine();
    expect(eng.cohort.compare(eng.cohort.sampleText()).count).toBe(4);
    expect(eng.blindChair.openLink("?blind=summit-study-systems")?.caseId).toBe("chegg");
  });
});
