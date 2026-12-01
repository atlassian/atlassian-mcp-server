import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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

function run(env) {
  const result = spawnSync("sh", [helper], { env: { PATH: process.env.PATH, ...env }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return { headers: JSON.parse(result.stdout), stderr: result.stderr };
}

function headers(env) {
  return run(env).headers;
}

async function writeAuthorization(dir, content, mode = 0o600) {
  const file = path.join(dir, "authorization");
  await fs.writeFile(file, content);
  await fs.chmod(file, mode);
  return file;
}

test("without an authorization file the helper prints no header, so OAuth stays on", async (t) => {
  const dir = await configDir(t);
  assert.deepEqual(headers({ ATLASSIAN_MCP_CONFIG_DIR: dir }), {});
});

test("an empty authorization file prints no header", async (t) => {
  const dir = await configDir(t);
  await writeAuthorization(dir, "\n");
  assert.deepEqual(headers({ ATLASSIAN_MCP_CONFIG_DIR: dir }), {});
});

test("the first line of the file becomes the Authorization header", async (t) => {
  const dir = await configDir(t);
  await writeAuthorization(dir, "Basic dXNlckBleGFtcGxlLmNvbTp0b2tlbg==\r\nignored\n");
  assert.deepEqual(headers({ ATLASSIAN_MCP_CONFIG_DIR: dir }), {
    Authorization: "Basic dXNlckBleGFtcGxlLmNvbTp0b2tlbg==",
  });
});

test("quotes and backslashes are escaped into valid JSON", async (t) => {
  const dir = await configDir(t);
  await writeAuthorization(dir, 'Bearer a"b\\c\n');
  assert.deepEqual(headers({ ATLASSIAN_MCP_CONFIG_DIR: dir }), { Authorization: 'Bearer a"b\\c' });
});

test("the default location is atlassian-mcp under XDG_CONFIG_HOME, then under ~/.config", async (t) => {
  const xdg = await configDir(t);
  await fs.mkdir(path.join(xdg, "atlassian-mcp"));
  await writeAuthorization(path.join(xdg, "atlassian-mcp"), "Bearer from-xdg\n");
  assert.deepEqual(headers({ XDG_CONFIG_HOME: xdg, HOME: "/nonexistent" }), { Authorization: "Bearer from-xdg" });

  const home = await configDir(t);
  await fs.mkdir(path.join(home, ".config", "atlassian-mcp"), { recursive: true });
  await writeAuthorization(path.join(home, ".config", "atlassian-mcp"), "Bearer from-home\n");
  assert.deepEqual(headers({ HOME: home }), { Authorization: "Bearer from-home" });
});

test("a pasted tab becomes a space and other control characters are dropped", async (t) => {
  const dir = await configDir(t);
  await writeAuthorization(dir, "Basic\tdXNlcjp0b2tlbg==\u0007\n");
  assert.deepEqual(headers({ ATLASSIAN_MCP_CONFIG_DIR: dir }), { Authorization: "Basic dXNlcjp0b2tlbg==" });
});

test("a file readable by other users still works but triggers a chmod warning", async (t) => {
  const dir = await configDir(t);
  await writeAuthorization(dir, "Bearer key\n", 0o644);
  const { headers: sent, stderr } = run({ ATLASSIAN_MCP_CONFIG_DIR: dir });
  assert.deepEqual(sent, { Authorization: "Bearer key" });
  assert.match(stderr, /readable by other users; run: chmod 600/);

  await fs.chmod(path.join(dir, "authorization"), 0o600);
  assert.equal(run({ ATLASSIAN_MCP_CONFIG_DIR: dir }).stderr, "");
});
