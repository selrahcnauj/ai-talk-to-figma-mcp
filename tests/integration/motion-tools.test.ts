import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerMotionTools } from "../../src/talk_to_figma_mcp/tools/motion-tools";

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

  registerMotionTools(server);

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

describe("Figma Motion Tools Suite (Phases 1-4)", () => {
  it("registers all 13 Figma Motion tools", () => {
    const { handlers } = makeServer();
    const expectedTools = [
      "get_motion_styles",
      "apply_animation_style",
      "remove_animation_style",
      "create_custom_motion_style",
      "update_custom_motion_style",
      "apply_keyframe_track",
      "remove_keyframe_track",
      "set_timeline_duration",
      "calculate_spring_curve",
      "apply_spring_animation",
      "stagger_children_animation",
      "get_node_animations",
      "clear_node_animations",
    ];
    for (const tool of expectedTools) {
      expect(handlers[tool]).toBeDefined();
    }
  });

  // ── Phase 1: Motion Styles & Presets ────────────────────────────────────────
  describe("Phase 1: Motion Styles & Presets", () => {
    it("get_motion_styles defaults includeBuiltIn and includeCustom to true", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("get_motion_styles", {});
      expect(mockSendCommand).toHaveBeenCalledWith("get_motion_styles", {
        includeBuiltIn: true,
        includeCustom: true,
      });
    });

    it("apply_animation_style forwards nodeId, styleId, duration, and timelineOffset", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("apply_animation_style", {
        nodeId: "1:10",
        styleId: "style:fade-in",
        duration: 0.4,
        timelineOffset: 0.1,
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "apply_animation_style",
        expect.objectContaining({
          nodeId: "1:10",
          styleId: "style:fade-in",
          duration: 0.4,
          timelineOffset: 0.1,
          autoExtendTimeline: true,
        })
      );
    });

    it("remove_animation_style supports optional styleId", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("remove_animation_style", { nodeId: "1:10" });
      expect(mockSendCommand).toHaveBeenCalledWith("remove_animation_style", {
        nodeId: "1:10",
        styleId: undefined,
      });
    });

    it("create_custom_motion_style parses entries array", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("create_custom_motion_style", {
        name: "Brand/Pop In",
        entries: [{ definitionStyleId: "fade-in", duration: 0.35 }],
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "create_custom_motion_style",
        expect.objectContaining({
          name: "Brand/Pop In",
          entries: [{ definitionStyleId: "fade-in", duration: 0.35 }],
        })
      );
    });

    it("update_custom_motion_style forwards addEntries and removeEntryIds", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("update_custom_motion_style", {
        customStyleId: "S:123",
        name: "Brand/Slide Up",
        removeEntryIds: ["entry:1"],
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "update_custom_motion_style",
        expect.objectContaining({
          customStyleId: "S:123",
          name: "Brand/Slide Up",
          removeEntryIds: ["entry:1"],
        })
      );
    });
  });

  // ── Phase 2: Manual Keyframe Tracks & Timelines ─────────────────────────────
  describe("Phase 2: Granular Manual Keyframe Tracks & Timelines", () => {
    it("apply_keyframe_track accepts shorthand field and keyframes with custom cubic bezier", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("apply_keyframe_track", {
        nodeId: "1:25",
        field: "TRANSLATION_X",
        keyframes: [
          { timelinePosition: 0, value: 0, easing: "LINEAR" },
          {
            timelinePosition: 0.5,
            value: 150,
            easing: {
              type: "CUSTOM_CUBIC_BEZIER",
              easingFunctionCubicBezier: { x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 },
            },
          },
        ],
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "apply_keyframe_track",
        expect.objectContaining({
          nodeId: "1:25",
          field: "TRANSLATION_X",
          autoExtendTimeline: true,
        })
      );
    });

    it("remove_keyframe_track forwards nodeId and field", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("remove_keyframe_track", {
        nodeId: "1:25",
        field: "ALL",
      });
      expect(mockSendCommand).toHaveBeenCalledWith("remove_keyframe_track", {
        nodeId: "1:25",
        field: "ALL",
      });
    });

    it("set_timeline_duration validates positive durationSeconds", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("set_timeline_duration", {
        nodeId: "1:25",
        durationSeconds: 2.5,
      });
      expect(mockSendCommand).toHaveBeenCalledWith("set_timeline_duration", {
        nodeId: "1:25",
        durationSeconds: 2.5,
        timelineId: undefined,
      });
    });
  });

  // ── Phase 3: Spring Physics & Easing Helpers ────────────────────────────────
  describe("Phase 3: Spring Physics & Easing Helpers", () => {
    it("calculate_spring_curve provides defaults for mass, stiffness, damping", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("calculate_spring_curve", {});
      expect(mockSendCommand).toHaveBeenCalledWith("calculate_spring_curve", {
        mass: 1,
        stiffness: 100,
        damping: 10,
      });
    });

    it("apply_spring_animation forwards tracks and physical spring config", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("apply_spring_animation", {
        nodeId: "1:40",
        tracks: [
          { field: "SCALE_X", fromValue: 0.8, toValue: 1 },
          { field: "OPACITY", fromValue: 0, toValue: 1 },
        ],
        spring: { mass: 1, stiffness: 180, damping: 14 },
        duration: 0.45,
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "apply_spring_animation",
        expect.objectContaining({
          nodeId: "1:40",
          duration: 0.45,
        })
      );
    });
  });

  // ── Phase 4: Multi-Layer Choreography & Inspection ──────────────────────────
  describe("Phase 4: Multi-Layer Choreography & Inspection", () => {
    it("stagger_children_animation supports parentNodeId, order, and staggerDelay", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("stagger_children_animation", {
        parentNodeId: "1:3",
        order: "TOP_TO_BOTTOM",
        staggerDelay: 0.05,
        duration: 0.35,
      });
      expect(mockSendCommand).toHaveBeenCalledWith(
        "stagger_children_animation",
        expect.objectContaining({
          parentNodeId: "1:3",
          order: "TOP_TO_BOTTOM",
          staggerDelay: 0.05,
          duration: 0.35,
        })
      );
    });

    it("get_node_animations defaults generateCodeSpecs to true", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("get_node_animations", { nodeId: "1:3" });
      expect(mockSendCommand).toHaveBeenCalledWith("get_node_animations", {
        nodeId: "1:3",
        includeChildren: false,
        generateCodeSpecs: true,
      });
    });

    it("clear_node_animations forwards recursive flag", async () => {
      const { call, mockSendCommand } = makeServer();
      await call("clear_node_animations", { nodeId: "1:3", recursive: true });
      expect(mockSendCommand).toHaveBeenCalledWith("clear_node_animations", {
        nodeId: "1:3",
        recursive: true,
      });
    });
  });
});
