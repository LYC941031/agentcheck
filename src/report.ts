import type { Issue, Report, Severity } from "./types.js";

const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "info"];
const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "严重", high: "高", medium: "中", info: "提示",
};
const DEDUCT: Record<Severity, number> = { critical: 25, high: 10, medium: 4, info: 1 };

export function scoreSection(issues: Issue[]): number {
  // Same rule repeated: first 3 deduct in full, further ones at 25%.
  // 25 identical mediums should not zero out a section.
  const seen = new Map<string, number>();
  let score = 100;
  for (const i of issues) {
    const n = seen.get(i.rule) ?? 0;
    seen.set(i.rule, n + 1);
    score -= DEDUCT[i.severity] * (n < 3 ? 1 : 0.25);
  }
  return Math.max(0, Math.round(score));
}

export function sortIssues(issues: Issue[]): Issue[] {
  return [...issues].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
  );
}

function fmtUsd(n: number): string {
  if (n === 0) return "$0";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

export function renderMarkdown(r: Report): string {
  const lines: string[] = [];
  lines.push(`# 代理落地体检报告`);
  lines.push("");
  lines.push(`- 扫描目录：\`${r.root}\``);
  lines.push(`- 生成时间：${r.generatedAt}`);
  lines.push(`- 技能 ${r.skills.length} 个 · MCP server ${r.mcpServers.length} 个 · 规范文件 ${r.specFiles.length} 个`);
  lines.push("");
  lines.push(`## 总分 ${r.scores.overall} / 100`);
  lines.push("");
  lines.push(`| 分项 | 分数 |`);
  lines.push(`|---|---|`);
  lines.push(`| 技能文件 | ${r.scores.skills ?? "无技能，未评分"} |`);
  lines.push(`| MCP 权限 | ${r.scores.mcp ?? "无 MCP 配置，未评分"} |`);
  lines.push(`| 成本 | ${r.scores.cost} |`);
  lines.push("");
  lines.push(
    `问题共 ${r.issues.length} 条：严重 ${r.counts.critical} · 高 ${r.counts.high} · 中 ${r.counts.medium} · 提示 ${r.counts.info}。`,
  );
  lines.push("");
  lines.push(`> 评分口径：每项 100 分起扣，严重 -25 / 高 -10 / 中 -4 / 提示 -1，同规则第 4 条起按 25% 扣；总分按技能 40% + MCP 40% + 成本 20% 加权（缺项时按剩余项重归一）。`);
  lines.push("");

  lines.push(`## 问题清单（按严重度）`);
  lines.push("");
  if (r.issues.length === 0) {
    lines.push("未发现问题。");
  } else {
    for (const i of sortIssues(r.issues)) {
      const loc = i.line ? `${i.file}:${i.line}` : i.file;
      lines.push(`- **[${SEVERITY_LABEL[i.severity]}]** \`${loc}\` ${i.message}`);
      lines.push(`  - 建议：${i.suggestion}`);
    }
  }
  lines.push("");

  if (r.skills.length > 0) {
    lines.push(`## 技能清单`);
    lines.push("");
    lines.push(`| 技能 | description 常驻 token（估算） | 正文 token（估算，触发时加载） | 文件 |`);
    lines.push(`|---|---|---|---|`);
    for (const s of [...r.skills].sort((a, b) => b.bodyTokens - a.bodyTokens)) {
      lines.push(`| ${s.name} | ${s.descriptionTokens} | ${s.bodyTokens.toLocaleString()} | \`${s.file}\` |`);
    }
    lines.push("");
  }

  if (r.mcpServers.length > 0) {
    lines.push(`## MCP server 清单`);
    lines.push("");
    lines.push(`| server | 启动方式 | 权限 | 工具数（估算） | 工具描述 token（估算） |`);
    lines.push(`|---|---|---|---|---|`);
    for (const s of r.mcpServers) {
      const start = s.url ?? `${s.command} ${s.args.join(" ")}`.trim();
      lines.push(
        `| ${s.name} | \`${start}\` | ${s.privileges.join("、") || "普通"} | ${s.estimatedTools}（${s.estimateBasis}） | ${s.estimatedToolTokens.toLocaleString()} |`,
      );
    }
    lines.push("");
  }

  const c = r.cost;
  lines.push(`## 成本估算`);
  lines.push("");
  lines.push(
    `常驻上下文约 **${c.residentTokens.toLocaleString()} token**（技能 description ${c.skillDescriptionTokens.toLocaleString()} + MCP 工具描述 ${c.mcpToolTokens.toLocaleString()} + 规范文件 ${c.specTokens.toLocaleString()}）。技能正文合计约 ${c.skillBodyTokensTotal.toLocaleString()} token，触发时才加载，不计入常驻。`,
  );
  lines.push("");
  if (c.top.length > 0) {
    lines.push(`最占上下文 Top ${c.top.length}：`);
    lines.push("");
    for (const t of c.top) lines.push(`- ${t.label}：约 ${t.tokens.toLocaleString()} token`);
    lines.push("");
  }
  lines.push(`| 模型（单价口径 ${c.priceTableDate}，估算） | 输入单价 $/百万 token | 每会话常驻成本 | 每月 100 会话 |`);
  lines.push(`|---|---|---|---|`);
  c.prices.forEach((p, idx) => {
    lines.push(
      `| ${p.model} | ${p.inputPerMillionUsd} | ${fmtUsd(c.perSession[idx].usd)} | ${fmtUsd(c.monthly100Sessions[idx].usd)} |`,
    );
  });
  lines.push("");
  lines.push(`> token 估算口径：中文字符约 0.9 token/字、其他字符约 4 字符/token，误差约 ±30%，只看量级。MCP 工具数无配置内清单时按 server 类型估算。成本未计缓存折扣与输出费用。`);
  lines.push("");
  lines.push(`---`);
  lines.push(`由 agentcheck 生成（本地静态扫描，不联网、不调 LLM、不修改你的文件）。`);
  lines.push("");
  return lines.join("\n");
}

export function renderTerminal(r: Report, useColor: boolean): string {
  const paint = (code: string, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
  const lines: string[] = [];
  lines.push(paint("1", `agentcheck 体检报告 — ${r.root}`));
  lines.push(
    `总分 ${paint(r.scores.overall >= 80 ? "32" : r.scores.overall >= 60 ? "33" : "31", String(r.scores.overall))}/100` +
      `（技能 ${r.scores.skills ?? "—"} · MCP ${r.scores.mcp ?? "—"} · 成本 ${r.scores.cost}）`,
  );
  lines.push(
    `技能 ${r.skills.length} 个 · MCP server ${r.mcpServers.length} 个 · 常驻上下文约 ${r.cost.residentTokens.toLocaleString()} token（估算）`,
  );
  lines.push(
    `问题 ${r.issues.length} 条：严重 ${r.counts.critical} · 高 ${r.counts.high} · 中 ${r.counts.medium} · 提示 ${r.counts.info}`,
  );
  const top = sortIssues(r.issues).slice(0, 10);
  for (const i of top) {
    const color = i.severity === "critical" || i.severity === "high" ? "31" : i.severity === "medium" ? "33" : "36";
    const loc = i.line ? `${i.file}:${i.line}` : i.file;
    lines.push(`  ${paint(color, `[${SEVERITY_LABEL[i.severity]}]`)} ${loc} ${i.message}`);
  }
  if (r.issues.length > top.length) lines.push(`  …其余 ${r.issues.length - top.length} 条见 Markdown 报告`);
  return lines.join("\n");
}
