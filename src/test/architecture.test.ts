// UX/Design Flexibility Contract, enforced: pure domain/engine/state, tokens-only styling, no `any`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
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
