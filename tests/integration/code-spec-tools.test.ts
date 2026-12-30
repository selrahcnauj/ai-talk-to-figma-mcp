import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerCodeSpecTools } from "../../src/talk_to_figma_mcp/tools/code-spec-tools";

jest.mock("../../src/talk_to_figma_mcp/utils/websocket", () => ({
  sendCommandToFigma: jest.fn().mockResolvedValue({ success: true }),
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

  registerCodeSpecTools(server);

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

describe("Figma Code, JSX & Spec Tools Suite (Phases 1-3)", () => {
  it("registers all 10 Figma Code, JSX & Spec tools", () => {
    const { handlers } = makeServer();
    const expectedTools = [
      "create_node_from_jsx",
      "extract_node_to_code",
      "create_code_block",
      "update_code_block",
      "get_node_css",
      "manage_dev_resources",
      "set_markdown_spec",
      "get_node_specs",
      "manage_spec_categories",
      "generate_canvas_spec_card",
    ];
    for (const tool of expectedTools) {
      expect(handlers[tool]).toBeDefined();
    }
  });

  // ── Phase 1: Code, JSX & Dev Resources ──────────────────────────────────────
  describe("Phase 1: Code, JSX & Dev Resources", () => {
    it("create_node_from_jsx accepts JSX string markup", async () => {
      const { call, mockSendCommand } = makeServer();
      const jsx = `<AutoLayout direction="vertical" padding={24} spacing={12} fill="#FFFFFF"><Text fontSize={20} fontWeight="bold">Sales</Text></AutoLayout>`;
      await call("create_node_from_jsx", { jsx, x: 100, y: 200 });
      expect(mockSendCommand).toHaveBeenCalledWith("create_node_from_jsx", {
        jsx,
        x: 100,
        y: 200,
      });
    });

    it("extract_node_to_code defaults format to REACT_TAILWIND and includeMotion to true", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("extract_node_to_code", { nodeId: "1:173" });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "extract_node_to_code",
        expect.objectContaining({
          nodeId: "1:173",
          format: "REACT_TAILWIND",
          includeMotion: true,
          maxDepth: 6,
          placeOnCanvas: false,
        })
      );
    });

    it("create_code_block defaults codeLanguage to TYPESCRIPT", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("create_code_block", {
        code: "export const Button = () => <button />;",
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "create_code_block",
        expect.objectContaining({
          code: "export const Button = () => <button />;",
          codeLanguage: "TYPESCRIPT",
          width: 560,
        })
      );
    });

    it("update_code_block forwards nodeId, code, and codeLanguage", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("update_code_block", {
        nodeId: "1:300",
        code: "body { margin: 0; }",
        codeLanguage: "CSS",
      });
      expect(mockSendCommand).toHaveBeenCalledWith("update_code_block", {
        nodeId: "1:300",
        code: "body { margin: 0; }",
        codeLanguage: "CSS",
      });
    });

    it("get_node_css forwards nodeId and includeChildren", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("get_node_css", { nodeId: "1:3", includeChildren: true });
      expect(mockSendCommand).toHaveBeenCalledWith("get_node_css", {
        nodeId: "1:3",
        includeChildren: true,
      });
    });

    it("manage_dev_resources supports ADD action with url and name", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("manage_dev_resources", {
        nodeId: "1:3",
        action: "ADD",
        url: "https://github.com/org/repo/blob/main/src/ModuleLink.tsx",
        name: "ModuleLink.tsx",
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "manage_dev_resources",
        expect.objectContaining({
          nodeId: "1:3",
          action: "ADD",
          url: "https://github.com/org/repo/blob/main/src/ModuleLink.tsx",
          name: "ModuleLink.tsx",
        })
      );
    });
  });

  // ── Phase 2: Figma Specs, Markdown & Categories ─────────────────────────────
  describe("Phase 2: Figma Specs, Markdown & Categories", () => {
    it("set_markdown_spec accepts markdown, pinnedProperties, categoryName, and devStatus", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("set_markdown_spec", {
        nodeId: "1:173",
        markdown: "## Module Link Spec\n- Hover state turns rule `#FF3E9F`",
        pinnedProperties: ["width", "height", "fills", "padding"],
        categoryName: "Interaction",
        categoryColor: "PINK",
        devStatus: "READY_FOR_DEV",
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "set_markdown_spec",
        expect.objectContaining({
          nodeId: "1:173",
          pinnedProperties: ["width", "height", "fills", "padding"],
          categoryName: "Interaction",
          categoryColor: "PINK",
          devStatus: "READY_FOR_DEV",
        })
      );
    });

    it("get_node_specs defaults includeChildren to true", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("get_node_specs", { nodeId: "1:3" });
      expect(mockSendCommand).toHaveBeenCalledWith("get_node_specs", {
        nodeId: "1:3",
        includeChildren: true,
      });
    });

    it("manage_spec_categories supports CREATE action", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("manage_spec_categories", {
        action: "CREATE",
        label: "Accessibility",
        color: "GREEN",
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "manage_spec_categories",
        expect.objectContaining({
          action: "CREATE",
          label: "Accessibility",
          color: "GREEN",
        })
      );
    });
  });

  // ── Phase 3: Visual On-Canvas Spec Document Cards ───────────────────────────
  describe("Phase 3: Visual On-Canvas Spec Document Cards", () => {
    it("generate_canvas_spec_card forwards structured sections and binds to target", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("generate_canvas_spec_card", {
        targetNodeId: "1:3",
        title: "Table of Contents — Spec",
        subtitle: "v1.0 // Enterprise Suite",
        status: "READY_FOR_DEV",
        overview: "Quicklink navigation hub for all 9 CEP-M modules.",
        sections: [
          {
            heading: "Behavioral Rules",
            body: "- Clicking any module card navigates to its section divider.",
          },
        ],
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "generate_canvas_spec_card",
        expect.objectContaining({
          targetNodeId: "1:3",
          title: "Table of Contents — Spec",
          status: "READY_FOR_DEV",
          autoExtractTargetSpecs: true,
          bindToTargetAnnotation: true,
        })
      );
    });
  });
});
