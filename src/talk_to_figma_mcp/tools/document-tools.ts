import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { sendCommandToFigma, joinChannel, listConnectedChannels } from "../utils/websocket";
import { filterFigmaNode } from "../utils/figma-helpers";
import { coerceJson, coerceBoolean } from "../utils/schema-helpers";

function filterComponentCatalog(
  result: any,
  opts: { search?: string; limit?: number; compact?: boolean },
  compactMapper: (item: any) => Record<string, any>
) {
  const { search, limit, compact = true } = opts;
  const rawList: any[] = Array.isArray(result)
    ? result
    : Array.isArray(result?.components)
    ? result.components
    : [];
  const q = search ? search.toLowerCase() : null;
  let filtered = q
    ? rawList.filter(
        (c) =>
          String(c?.name || "").toLowerCase().includes(q) ||
          String(c?.description || "").toLowerCase().includes(q) ||
          String(c?.libraryName || "").toLowerCase().includes(q)
      )
    : rawList;
  const totalMatched = filtered.length;
  if (limit !== undefined) {
    filtered = filtered.slice(0, limit);
  }
  const components = compact ? filtered.map(compactMapper) : filtered;
  return Array.isArray(result)
    ? components
    : { count: totalMatched, returned: components.length, components };
}

/**
 * Register document-related tools to the MCP server
 * @param server - The MCP server instance
 */
export function registerDocumentTools(server: McpServer): void {
  // Document Info Tool
  server.tool(
    "get_document_info",
    "Get current page info and top-level children in Figma",
    {
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max top-level children to return"),
    },
    async ({ limit }) => {
      try {
        const result = await sendCommandToFigma(
          "get_document_info",
          limit !== undefined ? { limit } : undefined
        );
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting document info: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Selection Tool
  server.tool(
    "get_selection",
    "Get information about the current selection in Figma",
    {},
    async () => {
      try {
        const result = await sendCommandToFigma("get_selection");
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result)
            }
          ]
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting selection: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Node Info Tool
  server.tool(
    "get_node_info",
    "Get node details (absoluteBoundingBox = global canvas coords; localPosition = parent-relative coords for move_node).",
    {
      nodeId: z.string().describe("Node ID"),
      depth: z.number().int().min(0).optional().describe("Child detail depth (default: 1; deeper children return id/name/type stubs)"),
      fields: coerceJson(z.array(z.string())).optional().describe("Property allowlist (e.g. ['id','name','type','absoluteBoundingBox','characters'])"),
    },
    async ({ nodeId, depth, fields }) => {
      try {
        const result = await sendCommandToFigma("get_node_info", {
          nodeId,
          depth: depth ?? 1,
          ...(fields ? { fields } : {}),
        });
        const filtered = filterFigmaNode(result, depth ?? 1);

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(filtered)
            }
          ]
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting node info: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Nodes Info Tool
  server.tool(
    "get_nodes_info",
    "Get detailed information about multiple nodes in Figma",
    {
      nodeIds: coerceJson(z.array(z.string())).describe("Array of node IDs to get information about"),
      depth: z.number().int().min(0).optional().describe("How many child levels to include in full detail. Deeper levels return only id/name/type stubs."),
      fields: coerceJson(z.array(z.string())).optional().describe("Optional allowlist of properties to return per node (e.g. ['id','name','type','absoluteBoundingBox','characters']) for ultra-fast lightweight reads"),
    },
    async ({ nodeIds, depth, fields }) => {
      try {
        const results = await sendCommandToFigma('get_nodes_info', {
          nodeIds,
          depth: depth ?? 1,
          ...(fields ? { fields } : {}),
        }) as any[];
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(results.map((result) => filterFigmaNode(result.document || result.info, depth ?? 1)))
            }
          ]
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting nodes info: ${error instanceof Error ? error.message : String(error)}`
            }
          ],
          isError: true,
        };
      }
    }
  );

  // Get Styles Tool
  server.tool(
    "get_styles",
    "Get styles from the current Figma document with optional type, search, limit, and compact filtering",
    {
      type: z
        .enum(["ALL", "COLOR", "TEXT", "EFFECT", "GRID"])
        .optional()
        .default("ALL")
        .describe("Style category filter (default: 'ALL')"),
      search: z
        .string()
        .optional()
        .describe("Case-insensitive substring filter on style name"),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max items to return per category"),
      compact: coerceBoolean
        .optional()
        .default(true)
        .describe("Strip verbose key/variationSettings metadata (default: true)"),
    },
    async ({ type = "ALL", search, limit, compact = true }) => {
      try {
        const result = (await sendCommandToFigma("get_styles")) as Record<string, any[]>;
        const q = search ? search.toLowerCase() : null;
        const filterList = (items: any[] | undefined, isText = false) => {
          let list = Array.isArray(items) ? items : [];
          if (q) {
            list = list.filter((s) => String(s?.name || "").toLowerCase().includes(q));
          }
          if (limit !== undefined) {
            list = list.slice(0, limit);
          }
          if (compact) {
            return list.map((s) =>
              isText
                ? { id: s.id, name: s.name, ...(s.fontSize !== undefined ? { fontSize: s.fontSize } : {}) }
                : { id: s.id, name: s.name }
            );
          }
          return list;
        };

        const filtered: Record<string, any[]> = {};
        if (type === "ALL" || type === "COLOR") filtered.colors = filterList(result?.colors);
        if (type === "ALL" || type === "TEXT") filtered.texts = filterList(result?.texts, true);
        if (type === "ALL" || type === "EFFECT") filtered.effects = filterList(result?.effects);
        if (type === "ALL" || type === "GRID") filtered.grids = filterList(result?.grids);

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(filtered),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting styles: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Get Local Components Tool
  server.tool(
    "get_local_components",
    "Get local components from the Figma document with optional search, limit, and compact filtering",
    {
      search: z
        .string()
        .optional()
        .describe("Case-insensitive substring filter on component name or description"),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max components to return"),
      compact: coerceBoolean
        .optional()
        .default(true)
        .describe("Keep only { id, key, name, description? } per component (default: true)"),
    },
    async ({ search, limit, compact = true }) => {
      try {
        const result = (await sendCommandToFigma("get_local_components")) as any;
        const payload = filterComponentCatalog(
          result,
          { search, limit, compact },
          (c) => ({
            id: c.id,
            key: c.key,
            name: c.name,
            ...(c.description ? { description: c.description } : {}),
          })
        );

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(payload),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting local components: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Get Remote Components Tool
  server.tool(
    "get_remote_components",
    "Get team library components in Figma with optional search, limit, and compact filtering",
    {
      search: z
        .string()
        .optional()
        .describe("Case-insensitive filter on name, libraryName, or description"),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max components to return"),
      compact: coerceBoolean
        .optional()
        .default(true)
        .describe("Keep only { key, name, libraryName? } per component (default: true)"),
    },
    async ({ search, limit, compact = true }) => {
      try {
        const result = await sendCommandToFigma("get_remote_components");
        const payload = filterComponentCatalog(
          result,
          { search, limit, compact },
          (c) => ({
            key: c.key,
            name: c.name,
            ...(c.libraryName ? { libraryName: c.libraryName } : {}),
          })
        );
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(payload)
            }
          ]
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting remote components: ${error instanceof Error ? error.message : String(error)}`
            }
          ],
          isError: true,
        };
      }
    }
  );

  // Text Node Scanning Tool
  server.tool(
    "scan_text_nodes",
    "Scan text nodes inside a Figma node with optional search and limit filtering",
    {
      nodeId: z.string().describe("Node ID to scan"),
      search: z
        .string()
        .optional()
        .describe("Case-insensitive filter on text characters or layer name"),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max text nodes to return"),
    },
    async ({ nodeId, search, limit }) => {
      try {
        const result = (await sendCommandToFigma("scan_text_nodes", {
          nodeId,
          useChunking: true,
          chunkSize: 10,
        })) as any;

        let output = result;
        if (search || limit !== undefined) {
          const q = search ? search.toLowerCase() : null;
          const filterNodes = (list: any[]) => {
            let items = q
              ? list.filter(
                  (t) =>
                    String(t?.characters || "").toLowerCase().includes(q) ||
                    String(t?.name || "").toLowerCase().includes(q)
                )
              : list;
            const matched = items.length;
            if (limit !== undefined) items = items.slice(0, limit);
            return { items, matched };
          };

          if (Array.isArray(result)) {
            const { items } = filterNodes(result);
            output = items;
          } else if (result && typeof result === "object" && Array.isArray(result.textNodes)) {
            const { items, matched } = filterNodes(result.textNodes);
            output = { ...result, matchedNodes: matched, textNodes: items };
          }
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(output),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error scanning text nodes: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Join Channel Tool
  server.tool(
    "join_channel",
    "Join a specific channel to communicate with Figma",
    {
      channel: z.string().describe("The name of the channel to join"),
    },
    async ({ channel }) => {
      try {
        if (!channel) {
          // If no channel provided, ask the user for input
          return {
            content: [
              {
                type: "text",
                text: "Please provide a channel name to join:",
              },
            ],
            followUp: {
              tool: "join_channel",
              description: "Join the specified channel",
            },
          };
        }

        // Use joinChannel instead of sendCommandToFigma to ensure currentChannel is updated
        await joinChannel(channel);

        return {
          content: [
            {
              type: "text",
              text: `Successfully joined channel: ${channel}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error joining channel: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Export Node as Image Tool
  server.tool(
    "export_node_as_image",
    "Export a node as an image from Figma",
    {
      nodeId: z.string().describe("The ID of the node to export"),
      format: z
        .enum(["PNG", "JPG", "SVG", "PDF"])
        .optional()
        .describe("Export format"),
      scale: z.coerce.number().positive().optional().describe("Export scale"),
    },
    async ({ nodeId, format, scale }) => {
      try {
        const result = await sendCommandToFigma("export_node_as_image", {
          nodeId,
          format: format || "PNG",
          scale: scale || 1,
        }, 120000); // 120 second timeout for image export
        const typedResult = result as { imageData: string; mimeType: string };

        return {
          content: [
            {
              type: "image",
              data: typedResult.imageData,
              mimeType: typedResult.mimeType || "image/png",
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error exporting node as image: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Create Page Tool
  server.tool(
    "create_page",
    "Create a new page in the current Figma document",
    {
      name: z.string().describe("Name for the new page"),
    },
    async ({ name }) => {
      try {
        const result = await sendCommandToFigma("create_page", { name });
        const typedResult = result as { id: string; name: string };
        return {
          content: [
            {
              type: "text",
              text: `Created page "${typedResult.name}" with ID: ${typedResult.id}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error creating page: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Delete Page Tool
  server.tool(
    "delete_page",
    "Delete a page from the current Figma document",
    {
      pageId: z.string().describe("ID of the page to delete"),
    },
    async ({ pageId }) => {
      try {
        const result = await sendCommandToFigma("delete_page", { pageId });
        const typedResult = result as { success: boolean; name: string };
        return {
          content: [
            {
              type: "text",
              text: `Deleted page "${typedResult.name}" successfully`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error deleting page: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Rename Page Tool
  server.tool(
    "rename_page",
    "Rename an existing page in the Figma document",
    {
      pageId: z.string().describe("ID of the page to rename"),
      name: z.string().describe("New name for the page"),
    },
    async ({ pageId, name }) => {
      try {
        const result = await sendCommandToFigma("rename_page", { pageId, name });
        const typedResult = result as { id: string; name: string; oldName: string };
        return {
          content: [
            {
              type: "text",
              text: `Renamed page from "${typedResult.oldName}" to "${typedResult.name}"`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error renaming page: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Get Pages Tool
  server.tool(
    "get_pages",
    "Get all pages in the current Figma document",
    {},
    async () => {
      try {
        const result = await sendCommandToFigma("get_pages");
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting pages: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // List Connected Figma Channels / Files Tool
  server.tool(
    "list_channels",
    "List all currently connected Figma plugin channels with their document names and active channel selection",
    {},
    async () => {
      try {
        const result = await listConnectedChannels();
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error listing channels: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // Duplicate Page Tool
  server.tool(
    "duplicate_page",
    "Duplicate an existing page in the Figma document, creating a complete copy of all its contents",
    {
      pageId: z.string().describe("ID of the page to duplicate"),
      name: z.string().optional().describe("Optional name for the duplicated page (defaults to 'Original Name (Copy)')"),
    },
    async ({ pageId, name }) => {
      try {
        const result = await sendCommandToFigma("duplicate_page", { pageId, name });
        const typedResult = result as { id: string; name: string; originalName: string };
        return {
          content: [
            {
              type: "text",
              text: `Duplicated page "${typedResult.originalName}" → "${typedResult.name}" with ID: ${typedResult.id}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error duplicating page: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}