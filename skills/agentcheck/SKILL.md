---
name: agentcheck
description: 当用户想检查代理配置是否安全、技能文件写得行不行、MCP 权限危不危险、常驻上下文烧多少钱时使用。运行 agentcheck 扫描仓库的技能、MCP 配置与规范文件，解读体检报告并按严重度给出修复顺序。不适用于运行时行为调试。
license: MIT
---

# 代理落地体检

## 流程

1. 在目标仓库根目录运行 `npx @lyc941031/agentcheck`（或本地 `node dist/cli.js <目录>`）。
   若当前代理已接入 agentcheck MCP server（`npx -y @lyc941031/agentcheck mcp`），优先调用工具：`checkup` 全仓体检、`check_skill` 单技能校验、`scan_mcp_config` 查 MCP 权限、`estimate_cost` 估常驻成本。工具默认只读，写报告文件需显式传 `write_report=true`，传之前先问用户。
2. 读生成的 `agentcheck-report.md`，先报总分与严重/高问题，再报成本 Top 项。
3. 修复顺序：严重（密钥、反弹 shell、文件系统全量授权）→ 高 → 中。密钥类问题先轮换再改配置。
4. 不要自动改用户文件；逐项给出改法，等用户确认。禁止把报告里的估算 token/成本说成实测值。

## 口径

- token 与 MCP 工具数是估算（±30% 量级），汇报时必须标注。
- 静态扫描宁可漏报不误报；「没查出」不等于「绝对安全」。
