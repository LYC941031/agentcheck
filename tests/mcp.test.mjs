import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "agentcheck-mcp-"));
  mkdirSync(path.join(root, "skills", "good"), { recursive: true });
  writeFileSync(
    path.join(root, "skills", "good", "SKILL.md"),
    "---\nname: good\ndescription: 当用户需要整理会议纪要时使用，提取结论与行动项清单等足够长的内容。\n---\n# 纪要\n",
  );
  writeFileSync(path.join(root, "AGENTS.md"), "# 规范\n");
  return root;
}

/** Minimal JSON-RPC over stdio client for smoke testing. */
function startServer() {
  const proc = spawn(process.execPath, [CLI, "mcp"], { stdio: ["pipe", "pipe", "pipe"] });
  let buf = "";
  const pending = new Map();
  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });
  let nextId = 1;
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, resolve);
      proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 10000).unref();
    });
  const notify = (method, params) =>
    proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  return { proc, request, notify };
}

test("mcp: initialize, tools/list, checkup call returns score", async () => {
  const root = fixture();
  const { proc, request, notify } = startServer();
  try {
    const init = await request("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "agentcheck-test", version: "0.0.0" },
    });
    assert.equal(init.result.serverInfo.name, "agentcheck");
    notify("notifications/initialized", {});

    const list = await request("tools/list", {});
    const names = list.result.tools.map((t) => t.name).sort();
    assert.deepEqual(names, ["check_skill", "checkup", "estimate_cost", "scan_mcp_config"]);

    const call = await request("tools/call", {
      name: "checkup",
      arguments: { dir: root },
    });
    assert.ok(!call.result.isError);
    assert.match(call.result.content[0].text, /总分 \d+\/100/);
    assert.equal(typeof call.result.structuredContent.scores.overall, "number");
    // read-only by default: no report file written
    assert.ok(!existsSync(path.join(root, "agentcheck-report.md")));

    const cost = await request("tools/call", {
      name: "estimate_cost",
      arguments: { dir: root },
    });
    assert.ok(!cost.result.isError);
    assert.match(cost.result.content[0].text, /常驻 token/);

    const bad = await request("tools/call", {
      name: "checkup",
      arguments: { dir: path.join(root, "does-not-exist") },
    });
    assert.equal(bad.result.isError, true);
  } finally {
    proc.kill();
  }
});
