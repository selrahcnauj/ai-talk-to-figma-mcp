import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getEnabledToolGroups } from "../../src/talk_to_figma_mcp/tools/index";
import { registerDocumentTools } from "../../src/talk_to_figma_mcp/tools/document-tools";
import { registerVariableTools } from "../../src/talk_to_figma_mcp/tools/variable-tools";

jest.mock("../../src/talk_to_figma_mcp/utils/websocket", () => ({
  sendCommandToFigma: jest.fn(),
  joinChannel: jest.fn(),
}));

function makeServer() {
  const server = new McpServer(
    { name: "test-server", version: "1.0.0" },
    { capabilities: { tools: {} } }
  );

  const handlers: Record<string, Function> = {};
  const schemas: Record<string, z.ZodObject<any>> = {};

  const originalTool = server.tool.bind(server);
  jest.spyOn(server, "tool").mockImplementation((...args: any[]) => {
    if (args.length === 4) {
      const [name, , schema, handler] = args;
      handlers[name] = handler;
      schemas[name] =
        Object.keys(schema).length > 0 ? z.object(schema) : z.object({});
    }
    return (originalTool as any)(...args);
  });

  registerDocumentTools(server);
  registerVariableTools(server);

  const mockSendCommand: jest.Mock =
    require("../../src/talk_to_figma_mcp/utils/websocket").sendCommandToFigma;

  async function call(toolName: string, args: any = {}) {
    mockSendCommand.mockClear();
    const schema = schemas[toolName];
    const validated = schema.parse(args);
    return handlers[toolName](validated, { meta: {} });
  }

  return { call, mockSendCommand, handlers };
}

describe("Token Management & QA Reliability Improvements", () => {
  describe("getEnabledToolGroups (FIGMA_MCP_PROFILE / FIGMA_MCP_TOOL_GROUPS)", () => {
    it("defaults to full profile with all 13 tool groups", () => {
      const groups = getEnabledToolGroups(undefined, undefined);
      expect(groups.size).toBe(13);
      expect(groups.has("document")).toBe(true);
      expect(groups.has("batch")).toBe(true);
      expect(groups.has("motion")).toBe(true);
      expect(groups.has("code-spec")).toBe(true);
    });

    it("supports slim profile for minimal schema token usage", () => {
      const groups = getEnabledToolGroups("slim", undefined);
      expect(Array.from(groups).sort()).toEqual([
        "batch",
        "document",
        "style",
        "variable",
      ]);
    });

    it("supports design profile", () => {
      const groups = getEnabledToolGroups("design", undefined);
      expect(Array.from(groups).sort()).toEqual([
        "batch",
        "component",
        "document",
        "image",
        "style",
        "svg",
        "variable",
      ]);
    });

    it("overrides profile when custom FIGMA_MCP_TOOL_GROUPS is set", () => {
      const groups = getEnabledToolGroups("full", "document, batch, motion");
      expect(Array.from(groups).sort()).toEqual(["batch", "document", "motion"]);
    });
  });

  describe("Catalog read filters & compact JSON", () => {
    it("removes blocked set_current_page tool from registration", () => {
      const { handlers } = makeServer();
      expect(handlers["set_current_page"]).toBeUndefined();
    });

    it("filters get_styles by type, search, limit and returns compact JSON", async () => {
      const { call, mockSendCommand } = makeServer();
      mockSendCommand.mockResolvedValue({
        colors: [
          { id: "c1", name: "Brand/Blue", key: "k1" },
          { id: "c2", name: "Neutral/Gray", key: "k2" },
        ],
        texts: [
          { id: "t1", name: "Heading 1", key: "k3", fontSize: 32, fontName: { family: "Inter", style: "Bold" } },
          { id: "t2", name: "Body/Normal", key: "k4", fontSize: 16, fontName: { family: "Inter", style: "Regular" } },
          { id: "t3", name: "Heading 2", key: "k5", fontSize: 24, fontName: { family: "Inter", style: "Bold" } },
        ],
        effects: [],
        grids: [],
      });

      const res = await call("get_styles", {
        type: "TEXT",
        search: "heading",
        limit: 1,
        compact: true,
      });

      const text = res.content[0].text;
      expect(text).not.toContain("\n  ");
      const parsed = JSON.parse(text);
      expect(parsed).toEqual({
        texts: [{ id: "t1", name: "Heading 1", fontSize: 32 }],
      });
    });

    it("filters get_local_components by search and limit", async () => {
      const { call, mockSendCommand } = makeServer();
      mockSendCommand.mockResolvedValue({
        count: 3,
        components: [
          { id: "1:1", key: "k1", name: "Button/Primary", description: "Main CTA" },
          { id: "1:2", key: "k2", name: "Card/Stat", description: "KPI card" },
          { id: "1:3", key: "k3", name: "Button/Secondary", description: "Alt CTA" },
        ],
      });

      const res = await call("get_local_components", {
        search: "button",
        limit: 1,
      });

      const parsed = JSON.parse(res.content[0].text);
      expect(parsed).toEqual({
        count: 2,
        returned: 1,
        components: [
          { id: "1:1", key: "k1", name: "Button/Primary", description: "Main CTA" },
        ],
      });
    });

    it("filters get_variables by collection, resolvedType, search, and limit", async () => {
      const { call, mockSendCommand } = makeServer();
      mockSendCommand.mockResolvedValue({
        collections: [
          {
            id: "col1",
            name: "Colors",
            modes: [{ modeId: "m1", name: "Light" }],
            variables: [
              { id: "v1", name: "brand/primary", resolvedType: "COLOR", valuesByMode: {} },
              { id: "v2", name: "brand/secondary", resolvedType: "COLOR", valuesByMode: {} },
              { id: "v3", name: "spacing/sm", resolvedType: "FLOAT", valuesByMode: {} },
            ],
          },
          {
            id: "col2",
            name: "Typography",
            modes: [],
            variables: [
              { id: "v4", name: "font/base", resolvedType: "FLOAT", valuesByMode: {} },
            ],
          },
        ],
      });

      const res = await call("get_variables", {
        collection: "color",
        resolvedType: "COLOR",
        search: "primary",
        limit: 5,
      });

      const parsed = JSON.parse(res.content[0].text);
      expect(parsed.collections).toHaveLength(1);
      expect(parsed.collections[0].variables).toEqual([
        { id: "v1", name: "brand/primary", resolvedType: "COLOR", valuesByMode: {} },
      ]);
    });

    it("filters get_remote_components by search and limit with compact fields", async () => {
      const { call, mockSendCommand } = makeServer();
      mockSendCommand.mockResolvedValue({
        count: 2,
        components: [
          { key: "rk1", name: "Icon/Search", description: "Magnifier", libraryName: "Core UI" },
          { key: "rk2", name: "Button/Ghost", description: "Ghost CTA", libraryName: "Core UI" },
        ],
      });

      const res = await call("get_remote_components", {
        search: "search",
        limit: 5,
      });

      const parsed = JSON.parse(res.content[0].text);
      expect(parsed).toEqual({
        count: 1,
        returned: 1,
        components: [{ key: "rk1", name: "Icon/Search", libraryName: "Core UI" }],
      });
    });

    it("filters scan_text_nodes by search and limit", async () => {
      const { call, mockSendCommand } = makeServer();
      mockSendCommand.mockResolvedValue({
        success: true,
        totalNodes: 3,
        textNodes: [
          { id: "t1", name: "Heading", characters: "Revenue" },
          { id: "t2", name: "Subtitle", characters: "Monthly active users" },
          { id: "t3", name: "KPI", characters: "Revenue Growth +12%" },
        ],
      });

      const res = await call("scan_text_nodes", {
        nodeId: "1:1",
        search: "revenue",
        limit: 1,
      });

      const parsed = JSON.parse(res.content[0].text);
      expect(parsed.matchedNodes).toBe(2);
      expect(parsed.textNodes).toEqual([{ id: "t1", name: "Heading", characters: "Revenue" }]);
    });

    it("omits repeated _note field from get_node_info responses", async () => {
      const { call, mockSendCommand } = makeServer();
      mockSendCommand.mockResolvedValue({
        id: "1:1",
        name: "Frame",
        type: "FRAME",
        absoluteBoundingBox: { x: 10, y: 20, width: 100, height: 50 },
        localPosition: { x: 10, y: 20 },
      });

      const res = await call("get_node_info", { nodeId: "1:1" });
      const parsed = JSON.parse(res.content[0].text);
      expect(parsed._note).toBeUndefined();
    });

    it("returns isError: true on caught tool failures", async () => {
      const { call, mockSendCommand } = makeServer();
      mockSendCommand.mockRejectedValue(new Error("Simulated failure"));

      const res = await call("get_styles", {});
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toContain("Simulated failure");
    });
  });
});
