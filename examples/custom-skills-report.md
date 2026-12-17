# 代理落地体检报告

- 扫描目录：`/home/hatch/workspace/custom-skills`
- 生成时间：2026-12-17T04:59:13.319Z
- 技能 14 个 · MCP server 0 个 · 规范文件 0 个

## 总分 84 / 100

| 分项 | 分数 |
|---|---|
| 技能文件 | 76 |
| MCP 权限 | 无 MCP 配置，未评分 |
| 成本 | 100 |

问题共 13 条：严重 0 · 高 0 · 中 12 · 提示 1。

> 评分口径：每项 100 分起扣，严重 -25 / 高 -10 / 中 -4 / 提示 -1，同规则第 4 条起按 25% 扣；总分按技能 40% + MCP 40% + 成本 20% 加权（缺项时按剩余项重归一）。

## 问题清单（按严重度）

- **[中]** `authenticated_measurement_runs/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `better-design/SKILL.md` 技能正文约 9,261 token（估算），偏大
  - 建议：考虑把低频细节移入 references/，正文保留决策路径。
- **[中]** `character-gacha/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `draft_box_state_verification/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `interactive_build_device_acceptance/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `local_machine_build_acceptance/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `prompt_crafter/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `recurring_site_publishing_checks/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `rule_change_scope_restatement/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `scheduled_monitor_data_preflight/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `user_completed_authentication/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[中]** `visual_asset_fix_verification/SKILL.md` 缺少 YAML frontmatter（Muse 靠 descriptor 能加载，但跨代理通用规范要求 frontmatter）
  - 建议：文件头加 ---\nname: <kebab-name>\ndescription: <触发条件+用途>\n---，保证 Codex/Cursor 等其他代理也能识别。
- **[提示]** `(全仓)` 未发现 AGENTS.md / CLAUDE.md 等规范文件，代理行为约束靠默认
  - 建议：加一份规范文件：项目结构、禁止事项、验证命令、提交纪律。

## 技能清单

| 技能 | description 常驻 token（估算） | 正文 token（估算，触发时加载） | 文件 |
|---|---|---|---|
| better-design | 211 | 9,261 | `better-design/SKILL.md` |
| scheduled_monitor_data_preflight | 0 | 3,791 | `scheduled_monitor_data_preflight/SKILL.md` |
| short-film-director | 196 | 3,253 | `short-film-director/SKILL.md` |
| local_machine_build_acceptance | 0 | 1,255 | `local_machine_build_acceptance/SKILL.md` |
| authenticated_measurement_runs | 0 | 1,204 | `authenticated_measurement_runs/SKILL.md` |
| prompt_crafter | 0 | 1,107 | `prompt_crafter/SKILL.md` |
| recurring_site_publishing_checks | 0 | 1,103 | `recurring_site_publishing_checks/SKILL.md` |
| interactive_build_device_acceptance | 0 | 1,091 | `interactive_build_device_acceptance/SKILL.md` |
| user_completed_authentication | 0 | 1,021 | `user_completed_authentication/SKILL.md` |
| rule_change_scope_restatement | 0 | 787 | `rule_change_scope_restatement/SKILL.md` |
| visual_asset_fix_verification | 0 | 737 | `visual_asset_fix_verification/SKILL.md` |
| draft_box_state_verification | 0 | 705 | `draft_box_state_verification/SKILL.md` |
| character-gacha | 0 | 609 | `character-gacha/SKILL.md` |
| minigame-juice | 69 | 238 | `minigame-juice/SKILL.md` |

## 成本估算

常驻上下文约 **476 token**（技能 description 476 + MCP 工具描述 0 + 规范文件 0）。技能正文合计约 26,162 token，触发时才加载，不计入常驻。

最占上下文 Top 3：

- 技能 better-design（description）：约 211 token
- 技能 short-film-director（description）：约 196 token
- 技能 minigame-juice（description）：约 69 token

| 模型（单价口径 2026-12，估算） | 输入单价 $/百万 token | 每会话常驻成本 | 每月 100 会话 |
|---|---|---|---|
| GPT-6.3 Astra（旗舰） | 8 | $0.0038 | $0.38 |
| 旗舰档通用估算 | 5 | $0.0024 | $0.24 |
| 中档模型通用估算 | 1 | $0.0005 | $0.05 |
| 轻量模型通用估算 | 0.25 | $0.0001 | $0.01 |

> token 估算口径：中文字符约 0.9 token/字、其他字符约 4 字符/token，误差约 ±30%，只看量级。MCP 工具数无配置内清单时按 server 类型估算。成本未计缓存折扣与输出费用。

---
由 agentcheck 生成（本地静态扫描，不联网、不调 LLM、不修改你的文件）。
