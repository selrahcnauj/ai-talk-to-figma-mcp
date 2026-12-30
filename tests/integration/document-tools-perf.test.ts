import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerDocumentTools } from "../../src/talk_to_figma_mcp/tools/document-tools";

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

describe("Document Tools Performance Optimizations (depth & fields forwarding)", () => {
  it("get_node_info defaults depth to 1 and forwards fields when provided", async () => {
    const { call, mockSendCommand } = makeServer();
    mockSendCommand.mockResolvedValue({
      id: "10:1",
      name: "Card",
      type: "FRAME",
      absoluteBoundingBox: { x: 0, y: 0, width: 320, height: 180 },
      localPosition: { x: 0, y: 0 },
      children: [{ id: "10:2", name: "Title", type: "TEXT" }],
      _childrenTruncated: true,
    });

    await call("get_node_info", { nodeId: "10:1" });
    expect(mockSendCommand).toHaveBeenCalledWith("get_node_info", {
      nodeId: "10:1",
      depth: 1,
    });

    await call("get_node_info", {
      nodeId: "10:1",
      depth: 2,
      fields: JSON.stringify(["id", "name", "type", "absoluteBoundingBox"]),
    });
    expect(mockSendCommand).toHaveBeenCalledWith("get_node_info", {
      nodeId: "10:1",
      depth: 2,
      fields: ["id", "name", "type", "absoluteBoundingBox"],
    });
  });

  it("get_nodes_info defaults depth to 1 and forwards depth and fields", async () => {
    const { call, mockSendCommand } = makeServer();
    mockSendCommand.mockResolvedValue([
      {
        nodeId: "10:1",
        document: { id: "10:1", name: "Card 1", type: "FRAME" },
      },
      {
        nodeId: "10:2",
        document: { id: "10:2", name: "Card 2", type: "FRAME" },
      },
    ]);

    await call("get_nodes_info", { nodeIds: ["10:1", "10:2"] });
    expect(mockSendCommand).toHaveBeenCalledWith("get_nodes_info", {
      nodeIds: ["10:1", "10:2"],
      depth: 1,
    });

    await call("get_nodes_info", {
      nodeIds: JSON.stringify(["10:1", "10:2"]),
      depth: 0,
      fields: ["id", "name", "type", "characters"],
    });
    expect(mockSendCommand).toHaveBeenCalledWith("get_nodes_info", {
      nodeIds: ["10:1", "10:2"],
      depth: 0,
      fields: ["id", "name", "type", "characters"],
    });
  });
});
