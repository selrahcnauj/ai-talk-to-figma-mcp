import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerDocumentTools } from "./document-tools";
import { registerCreationTools } from "./creation-tools";
import { registerModificationTools } from "./modification-tools";
import { registerTextTools } from "./text-tools";
import { registerComponentTools } from "./component-tools";
import { registerImageTools } from "./image-tools";
import { registerSvgTools } from "./svg-tools";
import { registerVariableTools } from "./variable-tools";
import { registerFigJamTools } from "./figjam-tools";
import { registerStyleTools } from "./style-tools";
import { registerMotionTools } from "./motion-tools";
import { registerCodeSpecTools } from "./code-spec-tools";
import { registerBatchTools } from "./batch-tools";

const ALL_TOOL_GROUPS = [
  "document",
  "batch",
  "creation",
  "modification",
  "text",
  "component",
  "image",
  "svg",
  "variable",
  "figjam",
  "style",
  "motion",
  "code-spec",
] as const;

const PROFILE_GROUPS: Record<string, readonly string[]> = {
  slim: ["document", "batch", "variable", "style"],
  design: ["document", "batch", "component", "variable", "style", "image", "svg"],
  full: ALL_TOOL_GROUPS,
};

/**
 * Determine which tool groups should be registered based on profile/env config.
 * Note: Even in 'slim' mode, `batch_execute` can invoke all plugin commands in code.js.
 */
export function getEnabledToolGroups(
  profile: string | undefined = process.env.FIGMA_MCP_PROFILE,
  groupsEnv: string | undefined = process.env.FIGMA_MCP_TOOL_GROUPS
): Set<string> {
  if (groupsEnv && groupsEnv.trim().length > 0) {
    const parsed = groupsEnv
      .split(",")
      .map((g) => g.trim().toLowerCase())
      .filter((g) => (ALL_TOOL_GROUPS as readonly string[]).includes(g));
    if (parsed.length > 0) {
      return new Set(parsed);
    }
  }

  const normalizedProfile = (profile || "full").trim().toLowerCase();
  const groupList = PROFILE_GROUPS[normalizedProfile] || ALL_TOOL_GROUPS;
  return new Set(groupList);
}

/**
 * Register Figma tools to the MCP server filtered by active profile/groups
 * @param server - The MCP server instance
 */
export function registerTools(server: McpServer): void {
  const enabled = getEnabledToolGroups();

  if (enabled.has("document")) registerDocumentTools(server);
  if (enabled.has("batch")) registerBatchTools(server);
  if (enabled.has("creation")) registerCreationTools(server);
  if (enabled.has("modification")) registerModificationTools(server);
  if (enabled.has("text")) registerTextTools(server);
  if (enabled.has("component")) registerComponentTools(server);
  if (enabled.has("image")) registerImageTools(server);
  if (enabled.has("svg")) registerSvgTools(server);
  if (enabled.has("variable")) registerVariableTools(server);
  if (enabled.has("figjam")) registerFigJamTools(server);
  if (enabled.has("style")) registerStyleTools(server);
  if (enabled.has("motion")) registerMotionTools(server);
  if (enabled.has("code-spec")) registerCodeSpecTools(server);
}

// Export all tool registration functions for individual usage if needed
export {
  registerDocumentTools,
  registerCreationTools,
  registerModificationTools,
  registerTextTools,
  registerComponentTools,
  registerImageTools,
  registerSvgTools,
  registerVariableTools,
  registerFigJamTools,
  registerStyleTools,
  registerMotionTools,
  registerCodeSpecTools,
  registerBatchTools,
};