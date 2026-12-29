import { validateAgentPluginPackage } from "./agent-plugin.mjs";
import { validateCursorFormats, validateOtherClientManifests } from "./client-formats.mjs";
import { addError, createValidationContext } from "./common.mjs";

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

  const geminiEndpoint =
    clientManifests.geminiManifest?.mcpServers?.["atlassian-rovo-mcp-server"]?.url;
  if (
    typeof portableEndpoint === "string" &&
    typeof geminiEndpoint === "string" &&
    portableEndpoint !== geminiEndpoint
  ) {
    addError(validation, "Agent Plugins mcp.json and gemini-extension.json endpoints must match.");
  }

  const serverRemotes = clientManifests.serverManifest?.remotes;
  if (
    typeof portableEndpoint === "string" &&
    Array.isArray(serverRemotes) &&
    !serverRemotes.some((remote) => remote?.url === portableEndpoint)
  ) {
    addError(
      validation,
      `MCP registry server.json.remotes must include the Agent Plugins endpoint "${portableEndpoint}".`
    );
  }

  await validateCursorFormats(validation, repoRoot, portableName);
  return {
    errors: [...validation.errors],
    warnings: [...validation.warnings],
  };
}
