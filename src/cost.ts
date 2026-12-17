import { readFileSync } from "node:fs";
import { estimateTokens, type CostEstimate, type CostItem, type Issue, type McpServerInfo, type PriceTier, type SkillInfo } from "./types.js";
import { rel } from "./discover.js";

/** 内置单价表，口径日期 2026-12，为量级估算，实际以各厂商官网为准。 */
export const PRICE_TABLE_DATE = "2026-12";
export const PRICES: PriceTier[] = [
  { model: "GPT-6.3 Astra（旗舰）", inputPerMillionUsd: 8, cachedInputPerMillionUsd: 0.4, note: "OpenAI 2026-12-11 发布价" },
  { model: "旗舰档通用估算", inputPerMillionUsd: 5, note: "主流旗舰模型量级" },
  { model: "中档模型通用估算", inputPerMillionUsd: 1, note: "主流中档模型量级" },
  { model: "轻量模型通用估算", inputPerMillionUsd: 0.25, note: "主流轻量模型量级" },
];

export function estimateCost(
  root: string,
  skills: SkillInfo[],
  servers: McpServerInfo[],
  specFiles: string[],
): { cost: CostEstimate; issues: Issue[] } {
  const issues: Issue[] = [];
  const items: CostItem[] = [];

  let skillDescriptionTokens = 0;
  for (const s of skills) {
    skillDescriptionTokens += s.descriptionTokens;
    if (s.descriptionTokens > 0) {
      items.push({ label: `技能 ${s.name}（description）`, tokens: s.descriptionTokens, kind: "skill-description" });
    }
  }
  let mcpToolTokens = 0;
  for (const s of servers) {
    mcpToolTokens += s.estimatedToolTokens;
    items.push({ label: `MCP ${s.name}（约 ${s.estimatedTools} 工具，估算）`, tokens: s.estimatedToolTokens, kind: "mcp-tools" });
  }
  let specTokens = 0;
  for (const f of specFiles) {
    try {
      const t = estimateTokens(readFileSync(f, "utf8"));
      specTokens += t;
      items.push({ label: `规范文件 ${rel(root, f)}`, tokens: t, kind: "spec" });
    } catch { /* ignore */ }
  }

  const residentTokens = skillDescriptionTokens + mcpToolTokens + specTokens;
  const skillBodyTokensTotal = skills.reduce((a, s) => a + s.bodyTokens, 0);
  const top = [...items].sort((a, b) => b.tokens - a.tokens).slice(0, 5);

  if (residentTokens > 30000) {
    issues.push({
      severity: "high", rule: "resident-context-huge", file: "(全仓)",
      message: `常驻上下文约 ${residentTokens.toLocaleString()} token（估算），还没开口就吃掉一大块窗口与费用`,
      suggestion: "砍掉不常用 MCP server；技能 description 精简；规范文件拆分按需加载。",
      section: "cost",
    });
  } else if (residentTokens > 15000) {
    issues.push({
      severity: "medium", rule: "resident-context-large", file: "(全仓)",
      message: `常驻上下文约 ${residentTokens.toLocaleString()} token（估算），偏高`,
      suggestion: "看 Top 5 占上下文项，优先处理 MCP 工具数与过长 description。",
      section: "cost",
    });
  }
  if (servers.length >= 8) {
    issues.push({
      severity: "medium", rule: "mcp-too-many", file: "(全仓)",
      message: `共 ${servers.length} 个 MCP server，工具描述常驻成本与误调用概率都上升`,
      suggestion: "按项目拆分配置，不要把所有 server 塞进全局配置。",
      section: "cost",
    });
  }

  const perSession = PRICES.map((p) => ({
    model: p.model,
    usd: (residentTokens / 1_000_000) * p.inputPerMillionUsd,
  }));
  const monthly100Sessions = perSession.map((p) => ({ model: p.model, usd: p.usd * 100 }));

  return {
    cost: {
      residentTokens, skillDescriptionTokens, mcpToolTokens, specTokens,
      skillBodyTokensTotal, top, perSession, monthly100Sessions,
      priceTableDate: PRICE_TABLE_DATE, prices: PRICES,
    },
    issues,
  };
}
