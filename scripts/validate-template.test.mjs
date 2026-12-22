import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { createFixture, runValidator, writeSkill } from "./validation/test-helpers.mjs";

const execFileAsync = promisify(execFile);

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

test("the Claude session-start note is printed by its hook command", async (t) => {
  const fixtureRoot = await createFixture(t);
  const config = JSON.parse(await fs.readFile(path.join(fixtureRoot, "claude-hooks", "hooks.json"), "utf8"));
  const [{ hooks: handlers }] = config.hooks.SessionStart;
  const note = await fs.readFile(path.join(fixtureRoot, "claude-hooks", "session-start-context.md"), "utf8");

  const { stdout } = await execFileAsync("sh", ["-c", handlers[0].command], {
    env: { ...process.env, CLAUDE_PLUGIN_ROOT: fixtureRoot },
  });

  assert.equal(stdout, note);
  assert.match(note, /if the Atlassian MCP server's instructions include a "Confluence creation" section, follow it/);
});

test("the CLI rejects a Claude session-start note that does not defer to the server's section", async (t) => {
  const fixtureRoot = await createFixture(t);
  const notePath = path.join(fixtureRoot, "claude-hooks", "session-start-context.md");

  await fs.writeFile(notePath, "Create work docs in Confluence.\n", "utf8");
  const unconditional = await runValidator(fixtureRoot);
  assert.equal(unconditional.exitCode, 1);
  assert.match(unconditional.stderr, /must point at the server's "Confluence creation" section/);

  await fs.rm(notePath);
  const missing = await runValidator(fixtureRoot);
  assert.equal(missing.exitCode, 1);
  assert.match(missing.stderr, /hooks\.SessionStart references missing file "claude-hooks\/session-start-context\.md"/);
});

test("the CLI rejects Claude hooks at the path Cursor also loads", async (t) => {
  const fixtureRoot = await createFixture(t);
  const manifestPath = path.join(fixtureRoot, ".claude-plugin", "plugin.json");
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  manifest.hooks = "./hooks/hooks.json";
  await fs.writeFile(manifestPath, JSON.stringify(manifest), "utf8");

  const result = await runValidator(fixtureRoot);

  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /must not use \.\/hooks\/hooks\.json, which Cursor also loads/);
});
