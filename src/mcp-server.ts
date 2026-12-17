/**
 * MCP server mode (stdio). stdout carries JSON-RPC only — logging to stderr.
 * Read-only by default: checkup only writes a report file when the caller
 * explicitly passes write_report=true. Scanning never touches the network
 * and never modifies the scanned directory otherwise.
 */
import { existsSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { runCheck, renderMarkdown } from "./index.js";
import { discover } from "./discover.js";
import { checkSkills } from "./skills.js";
import { checkMcp } from "./mcp.js";
import type { Issue } from "./types.js";

export const VERSION = "0.2.0";

const dirArg = z
  .string()
  .optional()
  .describe("Directory to scan (default: current working directory)");

function dirOf(value?: string): string {
  const dir = path.resolve(value && value.trim() ? value : process.cwd());
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new Error(`目录不存在或不可读：${dir}`);
  }
  return dir;
}

function ok(summary: string, structured: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: summary }],
    structuredContent: structured,
  };
}

function fail(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    content: [{ type: "text" as const, text: `Error: ${message}` }],
    structuredContent: { error: message },
    isError: true,
  };
}

function issueLines(issues: Issue[], limit = 20): string {
  if (issues.length === 0) return "无问题。";
  const order = { critical: 0, high: 1, medium: 2, info: 3 } as const;
  const sorted = [...issues].sort((a, b) => order[a.severity] - order[b.severity]);
  const lines = sorted
    .slice(0, limit)
    .map((i) => `- [${i.severity}] ${i.file}${i.line ? `:${i.line}` : ""} ${i.message}（建议：${i.suggestion}）`);
  if (sorted.length > limit) lines.push(`…另有 ${sorted.length - limit} 条，见 structuredContent.issues`);
  return lines.join("\n");
}

export function createAgentcheckServer(): McpServer {
  const server = new McpServer(
    { name: "agentcheck", version: VERSION },
    { capabilities: { tools: {} } },
  );

  server.registerTool(
    "checkup",
    {
      description:
        "Full agent-config checkup of a directory: skill files, MCP permissions, resident context cost, spec files. Returns overall/section scores (0-100), issue counts and issues with fix suggestions. Local static scan, read-only; writes a Markdown report only when write_report=true.",
      inputSchema: z.object({
        dir: dirArg,
        write_report: z
          .boolean()
          .optional()
          .describe("Write agentcheck-report.md into the scanned directory (default false)"),
        report_path: z
          .string()
          .optional()
          .describe("Report output path when write_report=true (default <dir>/agentcheck-report.md)"),
      }),
    },
    async (args) => {
      try {
        const root = dirOf(args.dir);
        const report = runCheck(root);
        let reportPath: string | null = null;
        if (args.write_report) {
          reportPath = path.resolve(args.report_path ?? path.join(root, "agentcheck-report.md"));
          writeFileSync(reportPath, renderMarkdown(report), "utf8");
        }
        const summary = [
          `总分 ${report.scores.overall}/100（技能 ${report.scores.skills ?? "无"} / MCP ${report.scores.mcp ?? "无"} / 成本 ${report.scores.cost}）`,
          `问题：严重 ${report.counts.critical}、高 ${report.counts.high}、中 ${report.counts.medium}、提示 ${report.counts.info}；技能 ${report.skills.length} 个，MCP server ${report.mcpServers.length} 个，常驻 token 约 ${report.cost.residentTokens.toLocaleString()}（估算）`,
          issueLines(report.issues),
          reportPath ? `报告已写入：${reportPath}` : "未写报告文件（write_report 未开启）。",
        ].join("\n");
        return ok(summary, {
          scores: report.scores,
          counts: report.counts,
          skills: report.skills as unknown as Record<string, unknown>[],
          mcpServers: report.mcpServers as unknown as Record<string, unknown>[],
          cost: report.cost as unknown as Record<string, unknown>,
          issues: report.issues as unknown as Record<string, unknown>[],
          reportPath,
        });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "check_skill",
    {
      description:
        "Validate a single skill: pass a SKILL.md file path, a skill directory, or a directory containing skills. Checks frontmatter (missing frontmatter/name/description is medium — Muse loads via descriptor, cross-agent specs require frontmatter), description trigger quality, size, and dangerous patterns in the skill and its scripts. Read-only.",
      inputSchema: z.object({
        path: z.string().describe("SKILL.md file, skill directory, or directory containing skills"),
      }),
    },
    async (args) => {
      try {
        const target = path.resolve(args.path);
        if (!existsSync(target)) throw new Error(`路径不存在：${target}`);
        let root: string;
        let files: string[];
        if (statSync(target).isFile()) {
          root = path.dirname(target);
          files = [target];
        } else {
          root = target;
          files = discover(target).skillFiles;
          const direct = path.join(target, "SKILL.md");
          if (files.length === 0 && existsSync(direct)) files = [direct];
        }
        if (files.length === 0) throw new Error(`未发现 SKILL.md：${target}`);
        const { skills, issues } = checkSkills(root, files);
        const summary = [
          `校验技能 ${skills.length} 个，问题 ${issues.length} 条。`,
          issueLines(issues),
        ].join("\n");
        return ok(summary, {
          skills: skills as unknown as Record<string, unknown>[],
          issues: issues as unknown as Record<string, unknown>[],
        });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "scan_mcp_config",
    {
      description:
        "Scan MCP configuration for permission risks: pass a config file (.mcp.json, mcp.json, .claude/settings.json, server.json) or a directory to discover configs in. Flags plaintext env secrets (values never shown), remote http, filesystem/shell/database/browser privileges, unpinned npx packages. Read-only.",
      inputSchema: z.object({
        path: z.string().optional().describe("MCP config file or directory (default: current working directory)"),
      }),
    },
    async (args) => {
      try {
        const target = path.resolve(args.path && args.path.trim() ? args.path : process.cwd());
        if (!existsSync(target)) throw new Error(`路径不存在：${target}`);
        let root: string;
        let files: string[];
        if (statSync(target).isFile()) {
          root = path.dirname(target);
          files = [target];
        } else {
          root = target;
          files = discover(target).mcpConfigFiles;
        }
        const { servers, issues } = checkMcp(root, files);
        const summary = [
          `MCP server ${servers.length} 个，问题 ${issues.length} 条。`,
          ...servers.map(
            (s) =>
              `- ${s.name}（${s.file}）权限：${s.privileges.join("、") || "未识别高权限"}；工具约 ${s.estimatedTools} 个（${s.estimateBasis}）`,
          ),
          issueLines(issues),
        ].join("\n");
        return ok(summary, {
          servers: servers as unknown as Record<string, unknown>[],
          issues: issues as unknown as Record<string, unknown>[],
        });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "estimate_cost",
    {
      description:
        "Estimate resident context cost of a directory's agent config: skill descriptions + MCP tool descriptions + spec files, top cost items, per-session and monthly (100 sessions) USD at the built-in price table. All token/cost figures are estimates with the basis stated. Read-only.",
      inputSchema: z.object({ dir: dirArg }),
    },
    async (args) => {
      try {
        const root = dirOf(args.dir);
        const report = runCheck(root);
        const c = report.cost;
        const summary = [
          `常驻 token 约 ${c.residentTokens.toLocaleString()}（估算，±30% 量级）：技能 description ${c.skillDescriptionTokens.toLocaleString()} + MCP 工具 ${c.mcpToolTokens.toLocaleString()} + 规范文件 ${c.specTokens.toLocaleString()}`,
          `Top 占上下文：${c.top.map((t) => `${t.label} 约 ${t.tokens.toLocaleString()}`).join("；") || "无"}`,
          `每会话成本（单价口径 ${c.priceTableDate}，估算）：${c.perSession.map((p) => `${p.model} $${p.usd.toFixed(4)}`).join("；")}`,
          `每月 100 会话：${c.monthly100Sessions.map((p) => `${p.model} $${p.usd.toFixed(2)}`).join("；")}`,
        ].join("\n");
        return ok(summary, { cost: c as unknown as Record<string, unknown> });
      } catch (err) {
        return fail(err);
      }
    },
  );

  return server;
}

export function startMcpServer(): void {
  serveStdio(() => createAgentcheckServer(), {
    onerror: (err) => {
      process.stderr.write(`agentcheck mcp error: ${err.message}\n`);
    },
  });
  process.stderr.write("agentcheck MCP server listening on stdio\n");
}
