import path from "node:path";
import { discover, rel } from "./discover.js";
import { checkSkills } from "./skills.js";
import { checkMcp } from "./mcp.js";
import { estimateCost } from "./cost.js";
import { scoreSection } from "./report.js";
import type { Issue, Report, Severity } from "./types.js";

export type { Report, Issue, Severity } from "./types.js";
export { renderMarkdown, renderTerminal } from "./report.js";

export function runCheck(rootInput: string): Report {
  const root = path.resolve(rootInput);
  const found = discover(root);
  const { skills, issues: skillIssues } = checkSkills(root, found.skillFiles);
  const { servers, issues: mcpIssues } = checkMcp(root, found.mcpConfigFiles);
  const { cost, issues: costIssues } = estimateCost(root, skills, servers, found.specFiles);

  const issues: Issue[] = [...skillIssues, ...mcpIssues, ...costIssues];
  if (found.specFiles.length === 0 && (skills.length > 0 || servers.length > 0)) {
    issues.push({
      severity: "info", rule: "spec-missing", file: "(全仓)",
      message: "未发现 AGENTS.md / CLAUDE.md 等规范文件，代理行为约束靠默认",
      suggestion: "加一份规范文件：项目结构、禁止事项、验证命令、提交纪律。",
      section: "spec",
    });
  }

  const skillsScore = skills.length > 0 ? scoreSection(skillIssues) : null;
  const mcpScore = servers.length > 0 ? scoreSection(mcpIssues) : null;
  const costScore = scoreSection(costIssues);

  const parts: [number, number][] = [];
  if (skillsScore !== null) parts.push([skillsScore, 0.4]);
  if (mcpScore !== null) parts.push([mcpScore, 0.4]);
  parts.push([costScore, 0.2]);
  const weightSum = parts.reduce((a, [, w]) => a + w, 0);
  const overall = Math.round(parts.reduce((a, [s, w]) => a + s * w, 0) / weightSum);

  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, info: 0 };
  for (const i of issues) counts[i.severity]++;

  return {
    root,
    generatedAt: new Date().toISOString(),
    scores: { overall, skills: skillsScore, mcp: mcpScore, cost: costScore },
    counts,
    skills,
    mcpServers: servers,
    specFiles: found.specFiles.map((f) => rel(root, f)),
    cost,
    issues,
  };
}
