export type Severity = "critical" | "high" | "medium" | "info";

export interface Issue {
  severity: Severity;
  rule: string;
  file: string; // path relative to scan root
  line?: number;
  message: string;
  suggestion: string;
  section: "skills" | "mcp" | "cost" | "spec";
}

export interface SkillInfo {
  name: string;
  file: string;
  description: string;
  descriptionTokens: number; // resident in context every session
  bodyTokens: number; // loaded on trigger
  bytes: number;
}

export interface McpServerInfo {
  name: string;
  file: string;
  command: string;
  args: string[];
  url?: string;
  envKeys: string[];
  estimatedTools: number;
  estimatedToolTokens: number;
  estimateBasis: string;
  privileges: string[];
}

export interface CostItem {
  label: string;
  tokens: number;
  kind: "skill-description" | "mcp-tools" | "spec";
}

export interface PriceTier {
  model: string;
  inputPerMillionUsd: number;
  cachedInputPerMillionUsd?: number;
  note: string;
}

export interface CostEstimate {
  residentTokens: number;
  skillDescriptionTokens: number;
  mcpToolTokens: number;
  specTokens: number;
  skillBodyTokensTotal: number;
  top: CostItem[];
  perSession: { model: string; usd: number }[];
  monthly100Sessions: { model: string; usd: number }[];
  priceTableDate: string;
  prices: PriceTier[];
}

export interface Report {
  root: string;
  generatedAt: string;
  scores: { overall: number; skills: number | null; mcp: number | null; cost: number };
  counts: Record<Severity, number>;
  skills: SkillInfo[];
  mcpServers: McpServerInfo[];
  specFiles: string[];
  cost: CostEstimate;
  issues: Issue[];
}

/** Token estimate heuristic (documented in report): CJK chars ≈0.9 token each,
 *  other chars ≈1 token per 4 chars. Rough ±30%, for magnitude only. */
export function estimateTokens(text: string): number {
  let cjk = 0;
  let other = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af)
    ) {
      cjk++;
    } else {
      other++;
    }
  }
  return Math.ceil(cjk * 0.9 + other / 4);
}
