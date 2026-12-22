import { validateAgentPluginPackage } from "./agent-plugin.mjs";
import { validateCursorFormats, validateOtherClientManifests } from "./client-formats.mjs";
import path from "node:path";
import { addError, createValidationContext, isPlainObject, readJsonFile } from "./common.mjs";

// The Claude Code manifest may point at its own MCP config (it adds a headersHelper for API token
// authentication). Every server there must keep the type and url of the same server in .mcp.json, so
// an endpoint change in .mcp.json cannot leave the Claude Code plugin behind.
async function validateClaudeMcpConfig(validation, repoRoot, clientManifests) {
  const claudeMcpPath = clientManifests.claudeManifest?.mcpServers;
  const nativeServers = clientManifests.nativeMcpConfig?.mcpServers;
  if (typeof claudeMcpPath !== "string" || !isPlainObject(nativeServers)) {
    return;
  }
  const resolved = path.resolve(repoRoot, claudeMcpPath);
  if (resolved === path.resolve(repoRoot, ".mcp.json")) {
    return;
  }

  const claudeMcpConfig = await readJsonFile(validation, resolved, "Claude plugin MCP config");
  const claudeServers = claudeMcpConfig?.mcpServers;
  if (!isPlainObject(claudeServers)) {
    addError(validation, `Claude plugin MCP config ${claudeMcpPath}: mcpServers must be an object.`);
    return;
  }

  const nativeNames = Object.keys(nativeServers).sort();
  const claudeNames = Object.keys(claudeServers).sort();
  if (nativeNames.join(",") !== claudeNames.join(",")) {
    addError(
      validation,
      `Claude plugin MCP config ${claudeMcpPath} must declare the same servers as .mcp.json ` +
        `(${claudeNames.join(", ")} !== ${nativeNames.join(", ")}).`
    );
  }
  for (const name of nativeNames) {
    const claudeServer = claudeServers[name];
    if (!isPlainObject(claudeServer)) {
      continue;
    }
    for (const field of ["type", "url"]) {
      if (claudeServer[field] !== nativeServers[name][field]) {
        addError(
          validation,
          `Claude plugin MCP config ${claudeMcpPath}: server "${name}" ${field} must match .mcp.json.`
        );
      }
    }
  }
}

export async function validateRepository(repoRoot) {
  const validation = createValidationContext(repoRoot);
  const portablePackage = await validateAgentPluginPackage(validation, repoRoot);
  const clientManifests = await validateOtherClientManifests(validation, repoRoot);

  const portableName = portablePackage.manifest?.name;
  const claudeName = clientManifests.claudeManifest?.name;
  if (typeof portableName === "string" && typeof claudeName === "string" && portableName !== claudeName) {
    addError(
      validation,
      `Agent Plugins and Claude plugin names must match ("${portableName}" !== "${claudeName}").`
    );
  }

  const portableEndpoint = portablePackage.mcpConfig?.mcpServers?.atlassian?.url;
  const nativeEndpoint = clientManifests.nativeMcpConfig?.mcpServers?.atlassian?.url;
  if (
    typeof portableEndpoint === "string" &&
    typeof nativeEndpoint === "string" &&
    portableEndpoint !== nativeEndpoint
  ) {
    addError(validation, "Agent Plugins mcp.json and native .mcp.json endpoints must match.");
  }

  await validateClaudeMcpConfig(validation, repoRoot, clientManifests);

  await validateCursorFormats(validation, repoRoot, portableName);
  return {
    errors: [...validation.errors],
    warnings: [...validation.warnings],
  };
}
