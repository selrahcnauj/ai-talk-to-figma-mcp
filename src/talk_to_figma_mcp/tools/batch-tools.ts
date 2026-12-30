import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { sendCommandToFigma } from "../utils/websocket";
import { coerceJson, coerceBoolean } from "../utils/schema-helpers";

/**
 * Register Figma Batching & Performance tools to the MCP server.
 * Collapses multi-step Figma mutations into single WebSocket + plugin round-trips:
 *  - batch_execute: Sequential command pipeline with $ref chaining, progress heartbeats, and rollback
 *  - batch_create_tree: Declarative nested JSON node tree creation with parallel font preloading
 *  - batch_modify_nodes: Bulk property, layout, fill/stroke, and text updates across many nodes
 *  - batch_delete_nodes: Bulk node deletion
 *  - batch_clone_and_place: Clone a source node/component N times with position, variant, and text overrides
 *
 * @param server - The MCP server instance
 */
export function registerBatchTools(server: McpServer): void {
  // 1. Universal Batch Command Executor with $ref chaining
  server.tool(
    "batch_execute",
    "Execute 1-200 commands in one round-trip with $ref chaining (\"$ref:<idOrIndex>.<field>\"). Prefer batch tools over multiple single-node calls.",
    {
      steps: coerceJson(
        z
          .array(
            z.object({
              id: z.string().optional().describe("Step ID for $ref:<id>.<field>"),
              command: z.string().describe("Plugin command name"),
              params: z
                .record(z.any())
                .optional()
                .default({})
                .describe("Command params; strings like \"$ref:<id>.<field>\" resolve from earlier outputs"),
            })
          )
          .min(1)
          .max(200)
      ).describe("Ordered command steps"),
      stopOnError: coerceBoolean.optional().default(true).describe("Halt on first error"),
      rollbackOnError: coerceBoolean.optional().default(false).describe("Delete created nodes on failure"),
      compact: coerceBoolean.optional().default(true).describe("Return compact { id, name, type } summaries"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("batch_execute", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error executing batch_execute: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 2. Declarative Nested Node Tree Builder
  server.tool(
    "batch_create_tree",
    "Preferred for new UI: create a nested Figma hierarchy (FRAME, TEXT, RECTANGLE, ELLIPSE, INSTANCE, SVG) in one call and return { ref -> nodeId }.",
    {
      parentId: z.string().describe("Target page or frame ID"),
      tree: coerceJson(z.record(z.any())).describe(
        "Node spec: { ref?, type, name?, x?, y?, width?, height?, fill?, stroke?, strokeWeight?, cornerRadius?, opacity?, visible?, clipsContent?, autoLayout?, layoutSizingHorizontal?, layoutSizingVertical?, text?, fontSize?, fontFamily?, fontStyle?, textAlignHorizontal?, textStyleId?, componentKey?, componentNodeId?, svg?, effects?, children? }"
      ),
      x: z.number().optional().describe("Root X override"),
      y: z.number().optional().describe("Root Y override"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("batch_create_tree", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error executing batch_create_tree: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 3. Bulk Property Updater
  server.tool(
    "batch_modify_nodes",
    "Bulk update properties (position, size, fill/stroke, radius, opacity, autoLayout, layoutSizing, text/font) on multiple nodes in one call.",
    {
      updates: coerceJson(
        z
          .array(
            z.object({
              nodeId: z.string().describe("Target node ID to update"),
              name: z.string().optional(),
              x: z.number().optional(),
              y: z.number().optional(),
              width: z.number().optional(),
              height: z.number().optional(),
              fillColor: z
                .any()
                .optional()
                .describe("Hex string ('#1E3A8A') or { r, g, b, a? } color (0-1) or empty array [] to clear fills"),
              strokeColor: z
                .any()
                .optional()
                .describe("Hex string ('#E5E7EB') or { r, g, b, a? } color (0-1) or empty array [] to clear strokes"),
              strokeWeight: z.number().optional(),
              cornerRadius: z.number().optional(),
              opacity: z.number().optional(),
              visible: z.boolean().optional(),
              clipsContent: z.boolean().optional(),
              layoutSizingHorizontal: z.enum(["FIXED", "HUG", "FILL"]).optional(),
              layoutSizingVertical: z.enum(["FIXED", "HUG", "FILL"]).optional(),
              autoLayout: z.record(z.any()).optional(),
              text: z.string().optional().describe("New characters for a TEXT node"),
              fontSize: z.number().optional(),
              fontName: z
                .object({
                  family: z.string(),
                  style: z.string(),
                })
                .optional(),
              textAlignHorizontal: z
                .enum(["LEFT", "CENTER", "RIGHT", "JUSTIFIED"])
                .optional(),
              textStyleId: z.string().optional(),
            })
          )
          .min(1)
          .max(200)
      ).describe("List of per-node update objects to apply in one call"),
      stopOnError: coerceBoolean
        .optional()
        .default(false)
        .describe("Stop processing remaining updates if one node fails (default: false)"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("batch_modify_nodes", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error executing batch_modify_nodes: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 4. Bulk Node Deletion
  server.tool(
    "batch_delete_nodes",
    "Delete up to 500 Figma nodes in one call.",
    {
      nodeIds: coerceJson(z.array(z.string()).min(1).max(500)).describe(
        "Array of node IDs to delete from Figma"
      ),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("batch_delete_nodes", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error executing batch_delete_nodes: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 5. Bulk Clone & Place with Overrides
  server.tool(
    "batch_clone_and_place",
    "Clone a node/instance N times into parentId with position, size, variantProperties, and textOverrides.",
    {
      sourceNodeId: z.string().describe("The source node or component instance ID to clone"),
      parentId: z.string().describe("Target page or container frame ID where clones will be appended"),
      items: coerceJson(
        z
          .array(
            z.object({
              name: z.string().optional(),
              x: z.number().optional(),
              y: z.number().optional(),
              width: z.number().optional(),
              height: z.number().optional(),
              variantProperties: z
                .record(z.string())
                .optional()
                .describe("Component variant/property overrides if cloning an INSTANCE"),
              textOverrides: z
                .record(z.string())
                .optional()
                .describe("Map of child TEXT node name -> replacement string inside the clone"),
            })
          )
          .min(1)
          .max(100)
      ).describe("List of clone placements and overrides"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("batch_clone_and_place", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error executing batch_clone_and_place: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
