# agentcheck 开发规范

- TypeScript + Node ≥20；扫描核心零依赖，运行时依赖仅 MCP 模式用的 @modelcontextprotocol/server + zod（与 citewatch 同栈）；frontmatter 手写解析，不引入 YAML 库。
- 扫描只读：不联网、不调 LLM、不修改被扫目录任何文件；MCP checkup 写报告必须显式 write_report=true。
- 宁可漏报不误报：新增危险规则必须带误报防护用例（正文警告语境不报）。
- 报告永不输出密钥明文；env 密钥只报键名。
- token/成本/工具数一律标注估算与口径日期。
- 改规则后跑 `npm test`，并重跑 examples/ 三份样本报告核对数字变化。
- 路径处理用 path 模块，保证 Windows PowerShell 可跑。
