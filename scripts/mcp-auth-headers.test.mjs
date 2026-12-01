import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const helper = path.join(path.dirname(fileURLToPath(import.meta.url)), "mcp-auth-headers.sh");

async function configDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "atlassian-mcp-auth-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

function headers(env) {
  return JSON.parse(execFileSync("sh", [helper], { env: { PATH: process.env.PATH, ...env }, encoding: "utf8" }));
}

test("without an authorization file the helper prints no header, so OAuth stays on", async (t) => {
  const dir = await configDir(t);
  assert.deepEqual(headers({ ATLASSIAN_MCP_CONFIG_DIR: dir }), {});
});

test("an empty authorization file prints no header", async (t) => {
  const dir = await configDir(t);
  await fs.writeFile(path.join(dir, "authorization"), "\n");
  assert.deepEqual(headers({ ATLASSIAN_MCP_CONFIG_DIR: dir }), {});
});

test("the first line of the file becomes the Authorization header", async (t) => {
  const dir = await configDir(t);
  await fs.writeFile(path.join(dir, "authorization"), "Basic dXNlckBleGFtcGxlLmNvbTp0b2tlbg==\r\nignored\n");
  assert.deepEqual(headers({ ATLASSIAN_MCP_CONFIG_DIR: dir }), {
    Authorization: "Basic dXNlckBleGFtcGxlLmNvbTp0b2tlbg==",
  });
});

test("quotes and backslashes are escaped into valid JSON", async (t) => {
  const dir = await configDir(t);
  await fs.writeFile(path.join(dir, "authorization"), 'Bearer a"b\\c\n');
  assert.deepEqual(headers({ ATLASSIAN_MCP_CONFIG_DIR: dir }), { Authorization: 'Bearer a"b\\c' });
});

test("the default location is atlassian-mcp under XDG_CONFIG_HOME, then under ~/.config", async (t) => {
  const xdg = await configDir(t);
  await fs.mkdir(path.join(xdg, "atlassian-mcp"));
  await fs.writeFile(path.join(xdg, "atlassian-mcp", "authorization"), "Bearer from-xdg\n");
  assert.deepEqual(headers({ XDG_CONFIG_HOME: xdg, HOME: "/nonexistent" }), { Authorization: "Bearer from-xdg" });

  const home = await configDir(t);
  await fs.mkdir(path.join(home, ".config", "atlassian-mcp"), { recursive: true });
  await fs.writeFile(path.join(home, ".config", "atlassian-mcp", "authorization"), "Bearer from-home\n");
  assert.deepEqual(headers({ HOME: home }), { Authorization: "Bearer from-home" });
});
