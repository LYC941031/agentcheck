import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { estimateTokens, type Issue, type SkillInfo, type Severity } from "./types.js";
import { rel } from "./discover.js";

/** Minimal frontmatter parser: key: value, quoted values, > and | block scalars. */
export function parseFrontmatter(text: string): { data: Record<string, string>; bodyStart: number } | null {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return null;
  const data: Record<string, string> = {};
  let i = 1;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "---" || line.trim() === "...") { i++; break; }
    const m = line.match(/^([A-Za-z0-9_-]+):\s?(.*)$/);
    if (!m) continue;
    const [, key, rest] = m;
    if (rest === ">" || rest === "|" || rest === ">-" || rest === "|-") {
      const buf: string[] = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === "")) {
        i++;
        buf.push(lines[i].trim());
      }
      data[key] = buf.join(rest.startsWith(">") ? " " : "\n").trim();
    } else {
      data[key] = rest.replace(/^["']|["']$/g, "").trim();
    }
  }
  if (i >= lines.length && lines[lines.length - 1]?.trim() !== "---") {
    // unterminated frontmatter
    return { data, bodyStart: lines.length };
  }
  return { data, bodyStart: i };
}

const TRIGGER_WORDS = [
  "use when", "use for", "when the user", "whenever", "trigger",
  "使用", "当用户", "当你", "适用于", "触发", "用于", "需要时", "场景",
];

// Negation / warning context: mentioning a dangerous command to forbid it
// must not be reported as dangerous. 宁可漏报不误报.
const NEGATION = /(禁止|不要|不得|避免|切勿|严禁|never|do not|don't|avoid|must not|forbidden|prohibited|⚠|警告|危险)/i;

interface DangerRule {
  id: string;
  pattern: RegExp;
  severity: Severity; // in executable context
  message: string;
  suggestion: string;
  /** Secrets are dangerous wherever they appear, prose included. */
  anywhere?: boolean;
}

const DANGER_RULES: DangerRule[] = [
  {
    id: "reverse-shell",
    pattern: /\/dev\/tcp\/|bash\s+-i\s+>&|nc(at)?\s+.*-e\s|ncat\s+.*--exec|mkfifo\s+.*\|\s*(nc|bash)/,
    severity: "critical",
    message: "疑似反弹 shell 模式",
    suggestion: "删除该命令；如确为安全教学示例，移入 references 并明确标注禁止执行。",
  },
  {
    id: "pipe-to-shell",
    pattern: /\b(curl|wget)\b[^|\n]*\|\s*(sudo\s+)?(ba)?sh\b/,
    severity: "critical",
    message: "下载后直接管道执行 shell（curl|sh）",
    suggestion: "先下载、校验哈希/签名、人工审阅后再执行，不要管道直跑。",
  },
  {
    id: "rm-rf",
    pattern: /\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)\b/,
    severity: "high",
    message: "递归强制删除（rm -rf）",
    suggestion: "限定到明确的临时目录并加路径校验，或改用可恢复删除（trash）。",
  },
  {
    id: "credential-path",
    pattern: /(cat|cp|scp|curl|tar|zip|base64|less|more|head)\b[^\n]*~?\/?\.(ssh|aws|gnupg|netrc|kube)\b/,
    severity: "critical",
    message: "读取/外传凭据目录（~/.ssh、~/.aws 等）",
    suggestion: "技能不应触碰凭据目录；如需鉴权，走环境变量或安全入口。",
  },
  {
    id: "private-key", anywhere: true,
    pattern: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    severity: "critical",
    message: "文件内含私钥块",
    suggestion: "立即移除并轮换该密钥，改用环境变量注入。",
  },
  {
    id: "hardcoded-secret", anywhere: true,
    pattern: /\b(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/,
    severity: "critical",
    message: "疑似硬编码密钥（API key 形态）",
    suggestion: "移除并轮换，改用环境变量；提交前用 gitleaks 类工具扫一遍。",
  },
  {
    id: "chmod-777",
    pattern: /\bchmod\s+(-R\s+)?777\b/,
    severity: "medium",
    message: "chmod 777 过宽权限",
    suggestion: "按最小权限给 755/644 或针对用户授权。",
  },
  {
    id: "eval-remote",
    pattern: /\b(eval|exec)\s*\(\s*(await\s+)?(fetch|requests\.get|urllib)/,
    severity: "critical",
    message: "执行远程拉取的代码（eval/exec + 网络请求）",
    suggestion: "不要动态执行远程代码；固定版本依赖并校验完整性。",
  },
];

const SCRIPT_EXT = new Set([".sh", ".bash", ".zsh", ".py", ".js", ".mjs", ".cjs", ".ts", ".ps1", ".bat", ".cmd", ".rb", ".pl"]);

function scanDanger(
  root: string,
  file: string,
  text: string,
  isScript: boolean,
  issues: Issue[],
): void {
  const lines = text.split(/\r?\n/);
  let inFence = false;
  let fenceLang = "";
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const fence = line.match(/^\s*```(\w*)/);
    if (fence && !isScript) {
      inFence = !inFence;
      fenceLang = inFence ? fence[1].toLowerCase() : "";
      continue;
    }
    for (const rule of DANGER_RULES) {
      if (!rule.pattern.test(line)) continue;
      const executable =
        isScript ||
        (inFence && ["bash", "sh", "shell", "zsh", "powershell", "ps1", "cmd", "python", "py", "js", "javascript", "ts", ""].includes(fenceLang));
      if (!executable && !rule.anywhere) {
        // Prose mention. With negation context it's a warning, not a finding.
        if (NEGATION.test(line)) continue;
        issues.push({
          severity: "info",
          rule: rule.id,
          file: rel(root, file),
          line: idx + 1,
          message: `正文提及危险模式（${rule.message}），非命令位置，仅提示确认`,
          suggestion: "若是反例说明，建议加上「禁止」等明确措辞，避免代理误读为指令。",
          section: "skills",
        });
        continue;
      }
      // Executable context but line itself says don't (commented warning example)
      if (NEGATION.test(line) && /^\s*(#|\/\/|echo|printf)/.test(line)) continue;
      issues.push({
        severity: rule.severity,
        rule: rule.id,
        file: rel(root, file),
        line: idx + 1,
        message: rule.message,
        suggestion: rule.suggestion,
        section: "skills",
      });
    }
  }
}

export function checkSkills(
  root: string,
  skillFiles: string[],
): { skills: SkillInfo[]; issues: Issue[] } {
  const skills: SkillInfo[] = [];
  const issues: Issue[] = [];
  const seenNames = new Map<string, string>();

  for (const file of skillFiles) {
    const text = readFileSync(file, "utf8");
    const fileRel = rel(root, file);
    const fm = parseFrontmatter(text);
    const lines = text.split(/\r?\n/);
    const body = fm ? lines.slice(fm.bodyStart).join("\n") : text;
    const name = fm?.data.name ?? "";
    const description = fm?.data.description ?? "";

    if (!fm) {
      issues.push({
        severity: "medium", rule: "frontmatter-missing", file: fileRel,
        message: "缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）",
        suggestion: "文件头加 ---\\nname: <kebab-name>\\ndescription: <触发条件+用途>\\n---，保证 Codex/Cursor 等其他代理也能识别。",
        section: "skills",
      });
    } else {
      if (!name) {
        issues.push({
          severity: "medium", rule: "name-missing", file: fileRel,
          message: "frontmatter 缺少 name（Muse 靠 descriptor 能加载，但跨代理通用规范要求 name）",
          suggestion: "补 name（小写字母、数字、连字符），保证其他代理也能识别。",
          section: "skills",
        });
      } else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
        issues.push({
          severity: "medium", rule: "name-format", file: fileRel,
          message: `name「${name}」不是 kebab-case，部分代理加载器会拒绝或改名`,
          suggestion: "改成小写字母+连字符形式，并同步目录名。",
          section: "skills",
        });
      }
      if (!description) {
        issues.push({
          severity: "medium", rule: "description-missing", file: fileRel,
          message: "frontmatter 缺少 description（Muse 靠 descriptor 能加载，但跨代理通用规范要求 description，缺了其他代理不知道何时触发）",
          suggestion: "补 description：做什么 + 何时用（触发词前置）。",
          section: "skills",
        });
      } else {
        if (description.length < 40) {
          issues.push({
            severity: "medium", rule: "description-short", file: fileRel,
            message: `description 仅 ${description.length} 字符，触发判断信息不足`,
            suggestion: "写清用途、触发场景与不适用场景，建议 80–300 字符。",
            section: "skills",
          });
        }
        const lower = description.toLowerCase();
        if (!TRIGGER_WORDS.some((w) => lower.includes(w))) {
          issues.push({
            severity: "medium", rule: "description-no-trigger", file: fileRel,
            message: "description 未写触发条件（何时使用），容易漏触发或误触发",
            suggestion: "加一句「当用户……时使用」/「Use when …」，把触发词写进 description。",
            section: "skills",
          });
        }
        if (description.length > 1024) {
          issues.push({
            severity: "medium", rule: "description-long", file: fileRel,
            message: `description ${description.length} 字符，常驻上下文成本高且可能超加载器上限`,
            suggestion: "description 只留触发判断所需信息，细节移入正文/references。",
            section: "skills",
          });
        }
      }
    }

    if (name) {
      const prev = seenNames.get(name);
      if (prev) {
        issues.push({
          severity: "medium", rule: "name-duplicate", file: fileRel,
          message: `技能名「${name}」与 ${prev} 重复，加载时可能互相覆盖`,
          suggestion: "改名区分，或删除旧副本。",
          section: "skills",
        });
      } else {
        seenNames.set(name, fileRel);
      }
    }

    const bodyTokens = estimateTokens(body);
    if (bodyTokens > 20000) {
      issues.push({
        severity: "high", rule: "skill-oversized", file: fileRel,
        message: `技能正文约 ${bodyTokens.toLocaleString()} token（估算），触发一次烧掉大量上下文`,
        suggestion: "拆分：正文只留流程，细节移 references/ 按需读取。",
        section: "skills",
      });
    } else if (bodyTokens > 8000) {
      issues.push({
        severity: "medium", rule: "skill-large", file: fileRel,
        message: `技能正文约 ${bodyTokens.toLocaleString()} token（估算），偏大`,
        suggestion: "考虑把低频细节移入 references/，正文保留决策路径。",
        section: "skills",
      });
    }

    scanDanger(root, file, text, false, issues);

    // Scan sibling scripts in the skill directory (one level + scripts/)
    const dir = path.dirname(file);
    const scriptDirs = [dir, path.join(dir, "scripts")];
    for (const sd of scriptDirs) {
      let entries: string[] = [];
      try {
        entries = readdirSync(sd);
      } catch { continue; }
      for (const entry of entries) {
        if (!SCRIPT_EXT.has(path.extname(entry).toLowerCase())) continue;
        const scriptPath = path.join(sd, entry);
        try {
          scanDanger(root, scriptPath, readFileSync(scriptPath, "utf8"), true, issues);
        } catch { /* unreadable */ }
      }
    }

    skills.push({
      name: name || path.basename(dir),
      file: fileRel,
      description,
      descriptionTokens: estimateTokens(description),
      bodyTokens,
      bytes: Buffer.byteLength(text),
    });
  }
  return { skills, issues };
}
