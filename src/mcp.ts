import { readFileSync } from "node:fs";
import { estimateTokens, type Issue, type McpServerInfo } from "./types.js";
import { rel } from "./discover.js";

/** Known server tool-count estimates (order of magnitude, labeled as estimate). */
const KNOWN_TOOL_COUNTS: [RegExp, number][] = [
  [/filesystem/i, 14],
  [/github/i, 40],
  [/gitlab/i, 30],
  [/postgres|mysql|sqlite|database/i, 8],
  [/playwright|puppeteer|browser/i, 25],
  [/memory/i, 9],
  [/fetch/i, 1],
  [/time/i, 2],
  [/sequential|thinking/i, 1],
  [/desktop-commander|shell|terminal|exec/i, 12],
  [/slack/i, 8],
  [/notion/i, 15],
  [/google|drive|gmail|calendar/i, 15],
];
const DEFAULT_TOOLS = 10;
const TOKENS_PER_TOOL = 150; // name+description+schema, rough average

const SECRET_KEY = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|AUTH|CREDENTIAL|PRIVATE)/i;
const PLACEHOLDER = /^(\$\{.*\}|<.*>|your[-_ ].*|xxx+|placeholder|changeme)$/i;

function stripJsonComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/,(\s*[}\]])/g, "$1");
}

interface RawServer {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  type?: string;
  tools?: unknown[];
  [k: string]: unknown;
}

function extractServers(parsed: unknown): Record<string, RawServer> | null {
  if (!parsed || typeof parsed !== "object") return null;
  const obj = parsed as Record<string, unknown>;
  for (const key of ["mcpServers", "servers", "mcp_servers"]) {
    const v = obj[key];
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return v as Record<string, RawServer>;
    }
  }
  // server.json (MCP registry manifest): describes this repo's own server
  if (typeof obj.name === "string" && (obj.packages || obj.remotes)) {
    return { [obj.name as string]: { command: "(registry manifest)" } };
  }
  return null;
}

export function checkMcp(
  root: string,
  configFiles: string[],
): { servers: McpServerInfo[]; issues: Issue[] } {
  const servers: McpServerInfo[] = [];
  const issues: Issue[] = [];

  for (const file of configFiles) {
    const fileRel = rel(root, file);
    let parsed: unknown;
    try {
      parsed = JSON.parse(stripJsonComments(readFileSync(file, "utf8")));
    } catch {
      issues.push({
        severity: "medium", rule: "mcp-config-unparseable", file: fileRel,
        message: "MCP 配置 JSON 解析失败，代理可能直接忽略该配置",
        suggestion: "用 JSON 校验工具检查逗号/引号；注释需确认加载器是否支持 JSONC。",
        section: "mcp",
      });
      continue;
    }
    const raw = extractServers(parsed);
    if (!raw) continue; // settings file without MCP servers: not a finding

    for (const [name, cfg] of Object.entries(raw)) {
      const command = cfg.command ?? "";
      const args = Array.isArray(cfg.args) ? cfg.args.map(String) : [];
      const url = typeof cfg.url === "string" ? cfg.url : undefined;
      const env = cfg.env && typeof cfg.env === "object" ? cfg.env : {};
      const privileges: string[] = [];
      const joined = `${name} ${command} ${args.join(" ")}`;

      // env plaintext secrets
      for (const [k, v] of Object.entries(env)) {
        const value = String(v);
        if (SECRET_KEY.test(k) && value.length >= 8 && !PLACEHOLDER.test(value)) {
          issues.push({
            severity: "high", rule: "mcp-env-secret", file: fileRel,
            message: `server「${name}」env.${k} 疑似明文密钥写在配置文件里（已脱敏，不显示值）`,
            suggestion: "改用 ${ENV_VAR} 引用系统环境变量，并确认该配置文件不进 git。",
            section: "mcp",
          });
        }
      }

      // http not https
      if (url && url.startsWith("http://")) {
        const local = /http:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(url);
        issues.push({
          severity: local ? "info" : "high", rule: "mcp-http", file: fileRel,
          message: local
            ? `server「${name}」使用本机 http（${url}），本机回环风险低`
            : `server「${name}」使用明文 http 连接远程 MCP（${url}），凭据与数据可被窃听`,
          suggestion: local ? "可保留；如暴露到局域网请改 https。" : "改 https，或通过 SSH 隧道/本机代理转发。",
          section: "mcp",
        });
      }

      // high privilege identification
      if (/filesystem|server-filesystem/i.test(joined)) {
        privileges.push("文件系统读写");
        const broad = args.some((a) => a === "/" || a === "~" || /^[A-Za-z]:\\?$/.test(a) || a === process.env.HOME);
        issues.push({
          severity: broad ? "critical" : "medium", rule: "mcp-filesystem-scope", file: fileRel,
          message: broad
            ? `server「${name}」文件系统权限指向根目录/家目录全量，代理可读写整台机器文件`
            : `server「${name}」具备文件系统读写权限，请确认授权目录最小化`,
          suggestion: "只授权项目目录，不要给 /、~ 或盘符根目录。",
          section: "mcp",
        });
      }
      if (/desktop-commander|shell|terminal|commander|exec|powershell/i.test(joined) ||
          /^(bash|sh|zsh|powershell|pwsh|cmd)(\.exe)?$/i.test(command)) {
        privileges.push("命令执行");
        issues.push({
          severity: "high", rule: "mcp-shell", file: fileRel,
          message: `server「${name}」具备命令执行权限，等于把终端交给代理`,
          suggestion: "确认确有需要；优先用受限工具替代通用 shell，并开启人工审批。",
          section: "mcp",
        });
      }
      if (/postgres|mysql|sqlite|mongodb|redis|database/i.test(joined)) {
        privileges.push("数据库访问");
        issues.push({
          severity: "medium", rule: "mcp-database", file: fileRel,
          message: `server「${name}」具备数据库访问权限`,
          suggestion: "使用只读账号连接生产库，写权限单独审批。",
          section: "mcp",
        });
      }
      if (/playwright|puppeteer|browser/i.test(joined)) {
        privileges.push("浏览器控制");
      }

      // auto-install of unpinned package
      if (/^(npx|pnpm|yarn|bunx|uvx|pipx)$/i.test(command) || args.includes("npx")) {
        const pkgArg = args.find((a) => !a.startsWith("-") && a.includes("/")) ?? args.find((a) => !a.startsWith("-"));
        const pinned = pkgArg ? /@\d+\.\d+/.test(pkgArg) : false;
        if (!pinned) {
          issues.push({
            severity: "info", rule: "mcp-unpinned", file: fileRel,
            message: `server「${name}」通过 ${command} 拉取未钉版本包（${pkgArg ?? "?"}），上游更新会自动生效`,
            suggestion: "钉死版本号（如 pkg@1.2.3），升级时人工确认变更。",
            section: "mcp",
          });
        }
      }

      // tool token estimate
      let estimatedTools: number;
      let basis: string;
      if (Array.isArray(cfg.tools) && cfg.tools.length > 0) {
        estimatedTools = cfg.tools.length;
        basis = "配置内 tools 列表实数";
      } else {
        // Match on command/args only: a server *named* io.github.x/y is not
        // the GitHub server.
        const cmdJoined = `${command} ${args.join(" ")}`;
        const known = KNOWN_TOOL_COUNTS.find(([re]) => re.test(cmdJoined));
        estimatedTools = known ? known[1] : DEFAULT_TOOLS;
        basis = known ? "按已知 server 类型估算" : `未知 server，按默认 ${DEFAULT_TOOLS} 个工具估算`;
      }
      const estimatedToolTokens =
        Array.isArray(cfg.tools) && cfg.tools.length > 0
          ? estimateTokens(JSON.stringify(cfg.tools))
          : estimatedTools * TOKENS_PER_TOOL;

      servers.push({
        name, file: fileRel, command, args, url,
        envKeys: Object.keys(env),
        estimatedTools, estimatedToolTokens,
        estimateBasis: basis, privileges,
      });
    }
  }
  return { servers, issues };
}
