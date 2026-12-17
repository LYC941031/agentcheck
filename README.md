# agentcheck — 代理落地体检

扫一遍你的仓库和代理配置，告诉你技能文件行不行、MCP 权限危不危险、成本烧在哪、规范缺什么，输出一份体检报告。

本地静态扫描：**不联网、不调 LLM、不需要 API key、不修改你的文件**（MCP 模式写报告需显式开启）。Node ≥ 20。

> English: agentcheck scans your repo's agent configuration — skills (SKILL.md), MCP server configs, and spec files (AGENTS.md/CLAUDE.md) — and reports skill quality issues, dangerous patterns, MCP permission risks, and estimated resident context cost, with a 0–100 score and fix suggestions. Local static analysis only: no network, no LLM calls, no file changes.

## 用法

```bash
npx @lyc941031/agentcheck            # 扫描当前目录，生成 agentcheck-report.md
npx @lyc941031/agentcheck ./my-repo  # 扫描指定目录
npx @lyc941031/agentcheck --json     # JSON 输出（CI 用）
npx @lyc941031/agentcheck --fail-on high   # 有 high 及以上问题时非零退出
npx @lyc941031/agentcheck mcp              # MCP server 模式（stdio），供代理调用
```

## MCP 模式

`agentcheck mcp` 启动 stdio MCP server，四个工具（只读，`checkup` 写报告需显式 `write_report=true`）：

| 工具 | 用途 |
|---|---|
| `checkup` | 全仓体检：总分/分项分、问题清单与修复建议 |
| `check_skill` | 单技能校验（SKILL.md 路径、技能目录或含技能的目录） |
| `scan_mcp_config` | MCP 配置权限扫描（配置文件或目录） |
| `estimate_cost` | 常驻上下文成本估算（标注估算口径） |

在支持 MCP 的代理里把 server 命令配成 `npx -y @lyc941031/agentcheck mcp` 即可。

Windows PowerShell 同样可用（`npx @lyc941031/agentcheck`）。

## 查什么

**技能文件**（`skills/`、`.claude/skills/`、`custom-skills/` 等任意位置的 `SKILL.md`，含同目录脚本）
- frontmatter（name/description）、name 格式、重名；缺 frontmatter/name/description 为**中等**——Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter
- description 触发条件质量：过短、无触发词、过长
- 正文体积与 token 估算
- 危险模式：反弹 shell、curl|sh、rm -rf、读凭据目录、硬编码密钥、私钥块、chmod 777、执行远程代码
  - 上下文判断：正文里写「禁止 rm -rf」是警告不是问题，不误报；脚本和代码块里的才按严重度报

**MCP 权限**（`.mcp.json`、`mcp.json`、`.claude/settings*.json`、`.cursor/mcp.json` 等）
- env 明文密钥（报告脱敏，永不显示值）
- 远程 http 明文连接
- 高权限识别：文件系统（授权范围是否过宽）、命令执行、数据库、浏览器控制
- npx/uvx 未钉版本包

**成本估算**
- 常驻上下文 = 技能 description + MCP 工具描述 + 规范文件（token 估算，口径写在报告里）
- 最占上下文 Top 5
- 按内置单价表（口径 2026-12，标注估算）算每会话与每月 100 会话成本

**评分**：技能 40% + MCP 40% + 成本 20%（缺项重归一）；每项 100 起扣，严重 -25/高 -10/中 -4/提示 -1，同规则第 4 条起按 25% 扣。

## 示例报告

`examples/` 下有三份真实样本报告：citewatch、作者本机技能集、mattpocock/skills（39 个技能）。

## 局限（说清楚）

- 静态正则扫描，宁可漏报不误报；混淆/拼接的危险命令查不到。
- token 与 MCP 工具数是估算（误差约 ±30%），只看量级。
- 不运行代理、不验证技能实际触发效果。

## 开发

```bash
npm install
npm test    # 构建 + node --test
node dist/cli.js <目录>
```

MIT License.
