#!/usr/bin/env node
import { writeFileSync, statSync } from "node:fs";
import path from "node:path";
import { runCheck, renderMarkdown, renderTerminal } from "./index.js";

const HELP = `agentcheck — 代理落地体检：扫技能文件、MCP 权限与常驻成本，出体检报告。
本地静态扫描，不联网、不调 LLM、不修改你的文件。

用法：
  agentcheck [目录] [选项]     默认扫描当前目录
  agentcheck mcp               启动 MCP server（stdio），供代理调用体检工具

选项：
  --out <文件>    Markdown 报告输出路径（默认 ./agentcheck-report.md）
  --json          输出 JSON 到 stdout（不写报告文件）
  --no-write      只看终端摘要，不写报告文件
  --fail-on <级>  达到该严重度即以非零码退出（critical|high|medium），供 CI 用
  -h, --help      显示帮助
  -v, --version   显示版本
`;

async function main(argv: string[]): Promise<number> {
  if (argv[0] === "mcp") {
    const { startMcpServer } = await import("./mcp-server.js");
    startMcpServer();
    return 0; // stdio server keeps the process alive
  }

  let dir = ".";
  let out: string | null = null;
  let json = false;
  let noWrite = false;
  let failOn: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") { console.log(HELP); return 0; }
    else if (a === "-v" || a === "--version") { console.log("agentcheck 0.2.0"); return 0; }
    else if (a === "--json") json = true;
    else if (a === "--no-write") noWrite = true;
    else if (a === "--out") out = argv[++i] ?? null;
    else if (a === "--fail-on") failOn = argv[++i] ?? null;
    else if (a.startsWith("-")) { console.error(`未知选项：${a}\n${HELP}`); return 2; }
    else dir = a;
  }

  const root = path.resolve(dir);
  try {
    if (!statSync(root).isDirectory()) throw new Error("not a directory");
  } catch {
    console.error(`目录不存在或不可读：${root}`);
    return 2;
  }

  const report = runCheck(root);

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(renderTerminal(report, Boolean(process.stdout.isTTY)));
    if (!noWrite) {
      const outPath = path.resolve(out ?? "agentcheck-report.md");
      writeFileSync(outPath, renderMarkdown(report), "utf8");
      console.log(`\nMarkdown 报告已写入：${outPath}`);
    }
  }

  if (failOn) {
    const order = ["critical", "high", "medium", "info"];
    const threshold = order.indexOf(failOn);
    if (threshold >= 0 && report.issues.some((i) => order.indexOf(i.severity) <= threshold)) {
      return 1;
    }
  }
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    if (process.argv[2] !== "mcp") process.exit(code);
  },
  (err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  },
);
