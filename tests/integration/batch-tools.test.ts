import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerBatchTools } from "../../src/talk_to_figma_mcp/tools/batch-tools";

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

  registerBatchTools(server);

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

describe("Figma Batching & Performance Tools Suite (Phases 1-2)", () => {
  it("registers all 5 batch tools", () => {
    const { handlers } = makeServer();
    const expectedTools = [
      "batch_execute",
      "batch_create_tree",
      "batch_modify_nodes",
      "batch_delete_nodes",
      "batch_clone_and_place",
    ];
    for (const tool of expectedTools) {
      expect(handlers[tool]).toBeDefined();
    }
  });

  describe("Phase 1: Core Batch Execution Engine", () => {
    it("batch_execute applies defaults and forwards $ref chaining steps", async () => {
      const { call, mockSendCommand } = makeServer();
      const steps = [
        {
          id: "card",
          command: "create_frame",
          params: { parentId: "281:53", name: "KPI Card", width: 320, height: 180 },
        },
        {
          command: "create_text",
          params: { parentId: "$ref:card.id", text: "$42,800", fontSize: 28 },
        },
      ];

      await call("batch_execute", { steps });

      expect(mockSendCommand).toHaveBeenCalledWith("batch_execute", {
        steps,
        stopOnError: true,
        rollbackOnError: false,
        compact: true,
      });
    });

    it("batch_execute coerces JSON string steps and string booleans", async () => {
      const { call, mockSendCommand } = makeServer();
      const steps = [
        {
          command: "move_node",
          params: { nodeId: "10:1", x: 100, y: 200 },
        },
      ];

      await call("batch_execute", {
        steps: JSON.stringify(steps),
        stopOnError: "false",
        rollbackOnError: "true",
        compact: "false",
      });

      expect(mockSendCommand).toHaveBeenCalledWith("batch_execute", {
        steps,
        stopOnError: false,
        rollbackOnError: true,
        compact: false,
      });
    });
  });

  describe("Phase 2: Declarative & Bulk Batch Tools", () => {
    it("batch_create_tree coerces JSON tree and forwards parentId, x, y", async () => {
      const { call, mockSendCommand } = makeServer();
      const tree = {
        ref: "root",
        type: "FRAME",
        name: "Stat Card",
        autoLayout: { direction: "vertical", padding: 24, spacing: 8 },
        fill: "#FFFFFF",
        cornerRadius: 16,
        children: [
          { ref: "title", type: "TEXT", text: "Revenue", fontSize: 14 },
        ],
      };

      await call("batch_create_tree", {
        parentId: "281:53",
        tree: JSON.stringify(tree),
        x: 50,
        y: 120,
      });

      expect(mockSendCommand).toHaveBeenCalledWith("batch_create_tree", {
        parentId: "281:53",
        tree,
        x: 50,
        y: 120,
      });
    });

    it("batch_modify_nodes defaults stopOnError to false and forwards updates", async () => {
      const { call, mockSendCommand } = makeServer();
      const updates = [
        { nodeId: "1:10", fillColor: "#1E3A8A", cornerRadius: 12 },
        { nodeId: "1:11", text: "Updated Title", fontSize: 24 },
      ];

      await call("batch_modify_nodes", { updates: JSON.stringify(updates) });

      expect(mockSendCommand).toHaveBeenCalledWith("batch_modify_nodes", {
        updates,
        stopOnError: false,
      });
    });

    it("batch_delete_nodes coerces JSON nodeIds array", async () => {
      const { call, mockSendCommand } = makeServer();
      const nodeIds = ["1:2", "1:3", "1:4"];

      await call("batch_delete_nodes", { nodeIds: JSON.stringify(nodeIds) });

      expect(mockSendCommand).toHaveBeenCalledWith("batch_delete_nodes", {
        nodeIds,
      });
    });

    it("batch_clone_and_place forwards sourceNodeId, parentId, and items", async () => {
      const { call, mockSendCommand } = makeServer();
      const items = [
        {
          name: "Card 1",
          x: 0,
          y: 0,
          textOverrides: { Title: "Users", Value: "12.4K" },
        },
        {
          name: "Card 2",
          x: 340,
          y: 0,
          variantProperties: { State: "Active" },
        },
      ];

      await call("batch_clone_and_place", {
        sourceNodeId: "1:173",
        parentId: "281:340",
        items: JSON.stringify(items),
      });

      expect(mockSendCommand).toHaveBeenCalledWith("batch_clone_and_place", {
        sourceNodeId: "1:173",
        parentId: "281:340",
        items,
      });
    });
  });
});
