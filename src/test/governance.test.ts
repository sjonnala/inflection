// Governance: the KB skill tree is pinned to a known mba-business-os commit and concept set, and CLAUDE.md
// states the contract. Any drift in concept ids, pillars or course codes fails CI.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import kb from "../data/kb-skill-tree.json";

const ROOT = join(__dirname, "..", "..");
const SRC = join(ROOT, "src");
const PINNED_COMMIT = "e34abd5be7f767ee0b3babdaffe33c3ce406dad0";
const PINNED_HASH = "sha256:32c0b82ac5da7443b879ff167bd4bf05d7404d2b21398e1e39a401b7053ec3b3";

/** sha256 over ASCII-sorted "id|pillarId|courseCode\n" lines. */
export function conceptSetHash(concepts: readonly { id: string; pillarId: string; courseCode: string }[]): string {
  const lines = concepts.map((c) => `${c.id}|${c.pillarId}|${c.courseCode}\n`).sort();
  return `sha256:${createHash("sha256").update(lines.join(""), "utf8").digest("hex")}`;
}

describe("KB pin", () => {
  it("records the pinned source repo, commit and count", () => {
    expect(kb.source.repo).toBe("sjonnala/mba-business-os");
    expect(kb.source.commit).toBe(PINNED_COMMIT);
    expect(kb.source.conceptCount).toBe(99);
    expect(kb.concepts.length).toBe(kb.source.conceptCount);
  });
  it("matches the pinned concept-set hash", () => {
    expect(kb.source.conceptSetHash).toBe(PINNED_HASH);
    expect(conceptSetHash(kb.concepts)).toBe(PINNED_HASH);
  });
  it("detects drift when a course code changes", () => {
    const drifted = kb.concepts.map((c, i) => (i === 0 ? { ...c, courseCode: `${c.courseCode}X` } : c));
    expect(conceptSetHash(drifted)).not.toBe(PINNED_HASH);
  });
  it("sorts lines in ASCII order so concept order in the file does not matter", () => {
    expect(conceptSetHash([...kb.concepts].reverse())).toBe(PINNED_HASH);
  });
});

describe("CLAUDE.md contract", () => {
  const path = join(ROOT, "CLAUDE.md");
  it("exists at the repo root and states the pin, ownership and zero-UI paths", () => {
    expect(existsSync(path)).toBe(true);
    const md = readFileSync(path, "utf8");
    for (const needle of [
      "Replay history's defining business inflection points",
      PINNED_COMMIT,
      PINNED_HASH,
      "#mba-ai",
      "sjonnala/mba-business-os",
      "graveyard_reversal",
      "contrarian_gauntlet",
      "radical",
      "src/domain",
      "src/engine",
      "src/state",
      "src/app/useGameStore.ts",
      "src/styles/tokens.css",
      "src/test/architecture.test.ts",
      "DESIGN.md",
    ]) expect(md).toContain(needle);
  });
});

describe("menu CLAUDE.md and modular repo memory (GS-501)", () => {
  it("keeps CLAUDE.md under 120 lines", () => {
    const lines = readFileSync(join(ROOT, "CLAUDE.md"), "utf8").trimEnd().split("\n").length;
    expect(lines).toBeLessThan(120);
  });
  it.each(["docs/DECISIONS.md", "docs/TRAPS.md", "docs/routines/add-scenario.md", "docs/routines/finish-pr.md", "docs/routines/visual-qa.md"])(
    "indexes %s from CLAUDE.md and the file exists",
    (doc) => {
      expect(existsSync(join(ROOT, doc))).toBe(true);
      expect(readFileSync(join(ROOT, "CLAUDE.md"), "utf8")).toContain(doc);
    },
  );
  it("keeps the explicit Rejections list in DECISIONS.md", () => {
    expect(readFileSync(join(ROOT, "docs", "DECISIONS.md"), "utf8")).toContain("## Rejections (Do Not Re-Propose)");
  });
  it("gives every trap a What happened and a Rule", () => {
    const traps = readFileSync(join(ROOT, "docs", "TRAPS.md"), "utf8").split(/^## /m).slice(1);
    expect(traps.length).toBeGreaterThanOrEqual(7);
    for (const t of traps) {
      expect(t).toContain("**What happened:**");
      expect(t).toContain("**Rule:**");
    }
  });
  it("keeps golden saves for every schema version", () => {
    for (const f of ["save-v0-legacy.json", "save-v1.json", "save-v2.json"]) expect(existsSync(join(SRC, "test", "fixtures", f))).toBe(true);
  });
});

describe("no emojis in shipped source", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|css|json)$/.test(p) ? [p] : [];
    });
  const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;
  it.each(["app", "components", "views", "data", "styles"])("src/%s has no emoji", (dir) => {
    const hits = files(join(SRC, dir)).filter((f) => EMOJI.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
