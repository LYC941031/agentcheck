import { readdirSync, statSync } from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", ".next", "coverage",
  "__pycache__", ".venv", "venv", "target", ".cache",
]);

const MCP_CONFIG_NAMES = new Set([
  ".mcp.json", "mcp.json", "claude_desktop_config.json",
]);

export interface Discovered {
  skillFiles: string[]; // absolute
  mcpConfigFiles: string[];
  specFiles: string[]; // AGENTS.md / CLAUDE.md etc, absolute
}

function walk(dir: string, depth: number, maxDepth: number, out: string[]): void {
  if (depth > maxDepth) return;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walk(full, depth + 1, maxDepth, out);
    } else if (e.isFile()) {
      out.push(full);
    }
  }
}

export function discover(root: string): Discovered {
  const all: string[] = [];
  walk(root, 0, 6, all);
  const skillFiles: string[] = [];
  const mcpConfigFiles: string[] = [];
  const specFiles: string[] = [];
  for (const f of all) {
    const base = path.basename(f);
    const rel = path.relative(root, f);
    const parts = rel.split(path.sep);
    if (base === "SKILL.md") skillFiles.push(f);
    else if (MCP_CONFIG_NAMES.has(base)) mcpConfigFiles.push(f);
    else if (
      /^settings(\.local)?\.json$/.test(base) &&
      parts.includes(".claude")
    ) {
      mcpConfigFiles.push(f);
    } else if (base === "AGENTS.md" || base === "CLAUDE.md" || base === ".cursorrules") {
      specFiles.push(f);
    }
  }
  // server.json at root (MCP registry manifest) also counts as MCP surface
  const serverJson = path.join(root, "server.json");
  try {
    if (statSync(serverJson).isFile()) mcpConfigFiles.push(serverJson);
  } catch { /* absent */ }
  return {
    skillFiles: skillFiles.sort(),
    mcpConfigFiles: [...new Set(mcpConfigFiles)].sort(),
    specFiles: specFiles.sort(),
  };
}

export function rel(root: string, file: string): string {
  return path.relative(root, file).split(path.sep).join("/");
}
