import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import test from "node:test";
import { createFixture, runValidator, writeSkill } from "./validation/test-helpers.mjs";

test("the repository package passes validation", async (t) => {
  const fixtureRoot = await createFixture(t);
  const result = await runValidator(fixtureRoot);

  assert.equal(result.exitCode, 0, result.stderr);
  assert.match(result.stdout, /Validation passed\./);
});

test("the CLI reports validation failures and exits with status 1", async (t) => {
  const fixtureRoot = await createFixture(t);
  await writeSkill(
    fixtureRoot,
    "capture-tasks-from-meeting-notes",
    `---
name: capture-tasks-from-meeting-notes
description: Test description
metadata: [unterminated
---`
  );

  const result = await runValidator(fixtureRoot);
  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /^Validation failed:/);
  assert.match(result.stderr, /contains invalid YAML frontmatter/);
});

test("the CLI rejects falsy primitive Agent Plugin root documents", async (t) => {
  const fixtureRoot = await createFixture(t);
  await Promise.all([
    fs.writeFile(path.join(fixtureRoot, "plugin.json"), "false\n", "utf8"),
    fs.writeFile(path.join(fixtureRoot, "mcp.json"), "false\n", "utf8"),
  ]);

  const result = await runValidator(fixtureRoot);

  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /Agent Plugins manifest must contain a JSON object\./);
  assert.match(result.stderr, /Agent Plugins mcp\.json must contain a JSON object\./);
});

test("the CLI rejects Gemini Agent configuration drift and invalid skill paths", async (t) => {
  const fixtureRoot = await createFixture(t);
  const manifestPath = path.join(fixtureRoot, ".gemini-plugin", "plugin.json");
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  manifest.name = "different-plugin";
  manifest.mcpServers = { atlassian: { url: "https://example.com/mcp" } };
  manifest.skills = ["../outside/SKILL.md", "./skills/not-present/SKILL.md"];
  await fs.writeFile(manifestPath, JSON.stringify(manifest), "utf8");

  const result = await runValidator(fixtureRoot);

  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /Gemini Agent and Claude plugin names must match/);
  assert.match(result.stderr, /mcpServers must reference/);
  assert.match(result.stderr, /Gemini Agent skills must reference root-level/);
  assert.match(result.stderr, /references missing path/);
});

test("the CLI rejects a non-object Gemini Agent manifest", async (t) => {
  const fixtureRoot = await createFixture(t);
  await fs.writeFile(path.join(fixtureRoot, ".gemini-plugin", "plugin.json"), "null\n", "utf8");

  const result = await runValidator(fixtureRoot);

  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /Gemini Agent plugin manifest must contain a JSON object/);
});

test("the CLI rejects Gemini-selected skills over 500 lines", async (t) => {
  const fixtureRoot = await createFixture(t);
  const skillPath = path.join(fixtureRoot, "skills", "assess-release", "SKILL.md");
  await fs.writeFile(skillPath, [
    "---", "name: assess-release", "description: Test description", "---",
    ...Array.from({ length: 497 }, () => "Text"),
  ].join("\n"), "utf8");

  const result = await runValidator(fixtureRoot);

  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /skill must be at most 500 lines/);
});

test("the CLI enforces Gemini body word limits without counting frontmatter", async (t) => {
  const fixtureRoot = await createFixture(t);
  const skillPath = path.join(fixtureRoot, "skills", "assess-release", "SKILL.md");
  const frontmatter = "---\nname: assess-release\ndescription: Test description\n---\n";
  await fs.writeFile(skillPath, frontmatter + Array(2999).fill("word").join(" "), "utf8");
  const passing = await runValidator(fixtureRoot);
  assert.equal(passing.exitCode, 0, passing.stderr);

  await fs.appendFile(skillPath, " word", "utf8");
  const failing = await runValidator(fixtureRoot);
  assert.equal(failing.exitCode, 1);
  assert.match(failing.stderr, /skill body must be under 3000 words/);
});

test("the CLI rejects falsy JSON roots in client and registry manifests", async (t) => {
  const fixtureRoot = await createFixture(t);
  await Promise.all([
    fs.writeFile(path.join(fixtureRoot, ".claude-plugin", "plugin.json"), "false\n", "utf8"),
    fs.writeFile(path.join(fixtureRoot, ".claude-plugin", "marketplace.json"), "null\n", "utf8"),
    fs.writeFile(path.join(fixtureRoot, "gemini-extension.json"), "0\n", "utf8"),
    fs.writeFile(path.join(fixtureRoot, ".mcp.json"), "[]\n", "utf8"),
    fs.writeFile(path.join(fixtureRoot, "server.json"), '""\n', "utf8"),
  ]);

  const result = await runValidator(fixtureRoot);

  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /Claude plugin manifest must contain a JSON object/);
  assert.match(result.stderr, /Claude marketplace manifest must contain a JSON object/);
  assert.match(result.stderr, /Gemini extension manifest must contain a JSON object/);
  assert.match(result.stderr, /Native \.mcp\.json must contain a JSON object/);
  assert.match(result.stderr, /MCP registry manifest server\.json must contain a JSON object/);
});

test("the CLI rejects duplicate Gemini Agent skill entries and endpoint drift", async (t) => {
  const fixtureRoot = await createFixture(t);
  const geminiPluginPath = path.join(fixtureRoot, ".gemini-plugin", "plugin.json");
  const geminiPlugin = JSON.parse(await fs.readFile(geminiPluginPath, "utf8"));
  geminiPlugin.skills.push(geminiPlugin.skills[0]);
  await fs.writeFile(geminiPluginPath, JSON.stringify(geminiPlugin), "utf8");

  const geminiExtPath = path.join(fixtureRoot, "gemini-extension.json");
  const geminiExt = JSON.parse(await fs.readFile(geminiExtPath, "utf8"));
  geminiExt.mcpServers["atlassian-rovo-mcp-server"].url = "https://mcp.atlassian.com/v1/mcp";
  await fs.writeFile(geminiExtPath, JSON.stringify(geminiExt), "utf8");

  const serverPath = path.join(fixtureRoot, "server.json");
  const server = JSON.parse(await fs.readFile(serverPath, "utf8"));
  server.remotes = [{ type: "streamable-http", url: "https://mcp.atlassian.com/v1/mcp" }];
  await fs.writeFile(serverPath, JSON.stringify(server), "utf8");

  const result = await runValidator(fixtureRoot);

  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /contains duplicate entry/);
  assert.match(result.stderr, /gemini-extension\.json endpoints must match/);
  assert.match(result.stderr, /server\.json\.remotes must include/);
});
