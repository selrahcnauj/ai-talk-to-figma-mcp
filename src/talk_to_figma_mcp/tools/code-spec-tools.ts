import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { sendCommandToFigma } from "../utils/websocket";
import { coerceJson, coerceBoolean } from "../utils/schema-helpers";

/**
 * Supported programming languages for Figma CodeBlockNode (`CODE_BLOCK`)
 */
export const CODE_BLOCK_LANGUAGES = [
  "TYPESCRIPT",
  "JAVASCRIPT",
  "CSS",
  "HTML",
  "JSON",
  "PYTHON",
  "GRAPHQL",
  "SQL",
  "RUST",
  "GO",
  "KOTLIN",
  "SWIFT",
  "RUBY",
  "CPP",
  "BASH",
  "DART",
  "PLAINTEXT",
] as const;

/**
 * Supported pinnable design properties on Figma Annotations / Specs
 */
export const SPEC_ANNOTATION_PROPERTIES = [
  "width",
  "height",
  "maxWidth",
  "minWidth",
  "maxHeight",
  "minHeight",
  "fills",
  "strokes",
  "effects",
  "strokeWeight",
  "cornerRadius",
  "textStyleId",
  "textAlignHorizontal",
  "fontFamily",
  "fontStyle",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "letterSpacing",
  "itemSpacing",
  "padding",
  "layoutMode",
  "alignItems",
  "opacity",
  "mainComponent",
  "gridRowGap",
  "gridColumnGap",
  "gridRowCount",
  "gridColumnCount",
  "gridRowAnchorIndex",
  "gridColumnAnchorIndex",
  "gridRowSpan",
  "gridColumnSpan",
] as const;

/**
 * Supported colors for Figma Annotation / Spec Categories (Figma API expects lowercase)
 */
export const SPEC_CATEGORY_COLORS = [
  "yellow",
  "orange",
  "red",
  "pink",
  "violet",
  "blue",
  "teal",
  "green",
] as const;

const SpecCategoryColorSchema = z
  .string()
  .transform((s) => s.toLowerCase())
  .pipe(z.enum(SPEC_CATEGORY_COLORS));

/**
 * Register Figma Code, JSX, and Spec tools to the MCP server.
 * Covers:
 *  - Phase 1: Bidirectional Figma Code (create_node_from_jsx, extract_node_to_code, create_code_block, update_code_block, get_node_css, manage_dev_resources)
 *  - Phase 2: Figma Specs & Markdown Documentation (set_markdown_spec, get_node_specs, manage_spec_categories)
 *  - Phase 3: Visual On-Canvas Spec Cards (generate_canvas_spec_card)
 *
 * @param server - The MCP server instance
 */
export function registerCodeSpecTools(server: McpServer): void {
  // ===========================================================================
  // PHASE 1: FIGMA CODE, JSX & DEV RESOURCES
  // ===========================================================================

  // 1. Create Node from JSX (Code -> Figma Layers)
  server.tool(
    "create_node_from_jsx",
    "Create native Figma layers from JSX markup (<AutoLayout>, <Frame>, <Text>, <Rectangle>, <Ellipse>, <SVG>) or JSON-JSX AST.",
    {
      jsx: z
        .union([z.string(), coerceJson(z.record(z.any()))])
        .describe("Figma JSX string or JSON element tree { type, props, children }"),
      parentId: z.string().optional().describe("Target parent node ID"),
      x: z.number().optional().describe("X coordinate"),
      y: z.number().optional().describe("Y coordinate"),
      name: z.string().optional().describe("Root node name override"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("create_node_from_jsx", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error creating node from JSX: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 2. Extract Node to Code (Figma Layers -> Figma Code Layer TSX / Figma JSX / CSS)
  server.tool(
    "extract_node_to_code",
    "Convert a Figma node tree to React + Tailwind + Motion TSX, Figma JSX (<AutoLayout>), and CSS.",
    {
      nodeId: z.string().describe("The ID of the Figma node or component to extract code from"),
      format: z
        .enum(["ALL", "REACT_TAILWIND", "FIGMA_JSX", "CSS"])
        .optional()
        .default("REACT_TAILWIND")
        .describe("Output code format (default: 'REACT_TAILWIND')"),
      componentName: z
        .string()
        .optional()
        .describe("Optional PascalCase name for the generated React component (derived from node name if omitted)"),
      includeMotion: coerceBoolean
        .optional()
        .default(true)
        .describe("Include Figma Motion animations as Framer Motion / motion/react props in the generated component"),
      maxDepth: z
        .number()
        .int()
        .min(1)
        .max(12)
        .optional()
        .default(6)
        .describe("Maximum child hierarchy depth to traverse (default: 6)"),
      placeOnCanvas: coerceBoolean
        .optional()
        .default(false)
        .describe("If true, places a syntax-highlighted Code Block / Code Layer card next to the source node on the canvas"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("extract_node_to_code", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error extracting node to code: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 3. Create Code Block / Code Layer Element on Canvas
  server.tool(
    "create_code_block",
    "Create a syntax-highlighted CODE_BLOCK or styled Code Layer card on the canvas.",
    {
      code: z.string().describe("The source code content to display in the code block"),
      codeLanguage: z
        .enum(CODE_BLOCK_LANGUAGES)
        .optional()
        .default("TYPESCRIPT")
        .describe("Syntax highlighting language (default: 'TYPESCRIPT')"),
      name: z.string().optional().describe("Optional layer name (e.g., 'Button.tsx')"),
      x: z.number().optional().default(0).describe("X position on the canvas or parent"),
      y: z.number().optional().default(0).describe("Y position on the canvas or parent"),
      width: z.number().positive().optional().default(560).describe("Width for fallback Code Layer card (default: 560)"),
      parentId: z.string().optional().describe("Optional parent node ID (defaults to current page)"),
      attachToNodeId: z
        .string()
        .optional()
        .describe("Optional target node ID to position this code block beside and link via metadata"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("create_code_block", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error creating code block: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 4. Update Code Block
  server.tool(
    "update_code_block",
    "Update the source code content, syntax language, or title of an existing CODE_BLOCK or Code Layer card on the canvas.",
    {
      nodeId: z.string().describe("The ID of the CODE_BLOCK or Code Layer frame node to update"),
      code: z.string().optional().describe("New source code string"),
      codeLanguage: z.enum(CODE_BLOCK_LANGUAGES).optional().describe("New syntax highlighting language"),
      name: z.string().optional().describe("Optional new node name"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("update_code_block", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error updating code block: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 5. Get Node CSS (Native node.getCSSAsync)
  server.tool(
    "get_node_css",
    "Extract computed CSS (node.getCSSAsync), inferredAutoLayout, and bound variables.",
    {
      nodeId: z.string().describe("The ID of the node to extract CSS from"),
      includeChildren: coerceBoolean
        .optional()
        .default(false)
        .describe("Also extract computed CSS for direct child nodes"),
    },
    async ({ nodeId, includeChildren = false }) => {
      try {
        const result = await sendCommandToFigma("get_node_css", {
          nodeId,
          includeChildren,
        });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error extracting CSS from node: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 6. Manage Dev Resources (GitHub / Storybook / Code Layer Links)
  server.tool(
    "manage_dev_resources",
    "List, add, edit, or delete Dev Mode resources (GitHub, Storybook, docs links) on a node.",
    {
      nodeId: z.string().describe("The ID of the target Figma node"),
      action: z
        .enum(["LIST", "ADD", "EDIT", "DELETE"])
        .default("LIST")
        .describe("Operation to perform on the node's dev resources"),
      url: z
        .string()
        .optional()
        .describe("Target URL (required for ADD, EDIT currentUrl, and DELETE)"),
      name: z
        .string()
        .optional()
        .describe("Display name for the dev resource (optional for ADD and EDIT)"),
      newUrl: z.string().optional().describe("New URL when action is EDIT"),
      includeChildren: coerceBoolean
        .optional()
        .default(false)
        .describe("When action is LIST, whether to include dev resources from child nodes"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("manage_dev_resources", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error managing dev resources: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // ===========================================================================
  // PHASE 2: FIGMA SPECS, MARKDOWN DOCS & ANNOTATION CATEGORIES
  // ===========================================================================

  // 7. Set Markdown Spec (Annotations, Pinned Properties, Description Markdown & Dev Status)
  server.tool(
    "set_markdown_spec",
    "Attach a Markdown spec (labelMarkdown), pinned properties, category, descriptionMarkdown, and devStatus to a node.",
    {
      nodeId: z.string().describe("The ID of the target node"),
      markdown: z
        .string()
        .optional()
        .describe("Rich Markdown content for the spec annotation (supports ## headings, **bold**, lists, links, and ```code``` blocks)"),
      pinnedProperties: coerceJson(z.array(z.enum(SPEC_ANNOTATION_PROPERTIES)))
        .optional()
        .describe("Array of design properties to pin in the spec (e.g., ['width', 'height', 'fills', 'padding', 'itemSpacing', 'cornerRadius'])"),
      categoryId: z
        .string()
        .optional()
        .describe("Optional AnnotationCategory ID to categorize this spec"),
      categoryName: z
        .string()
        .optional()
        .describe("Optional category name (e.g., 'Interaction', 'Accessibility', 'API Contract'). Auto-creates or matches existing category if categoryId is omitted."),
      categoryColor: SpecCategoryColorSchema
        .optional()
        .default("blue")
        .describe("Color if creating a new category by categoryName (default: 'blue', case-insensitive)"),
      appendAnnotation: coerceBoolean
        .optional()
        .default(false)
        .describe("If true, appends to existing annotations on the node instead of replacing them"),
      componentDescriptionMarkdown: z
        .string()
        .optional()
        .describe("If the node is a COMPONENT or COMPONENT_SET, also sets its native descriptionMarkdown property"),
      devStatus: z
        .enum(["READY_FOR_DEV", "COMPLETED", "NONE"])
        .optional()
        .describe("Optional Dev Mode handoff status to set on top-level frames/components"),
      devStatusDescription: z
        .string()
        .optional()
        .describe("Optional release notes or handoff description for devStatus"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("set_markdown_spec", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error setting markdown spec: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 8. Get Node Specs
  server.tool(
    "get_node_specs",
    "Read Markdown specs, pinned properties, categories, descriptionMarkdown, devStatus, and devResources on a node.",
    {
      nodeId: z.string().describe("The ID of the node to read specs from"),
      includeChildren: coerceBoolean
        .optional()
        .default(true)
        .describe("Traverse descendant nodes and collect all annotated specs within the container (default: true)"),
    },
    async ({ nodeId, includeChildren = true }) => {
      try {
        const result = await sendCommandToFigma("get_node_specs", {
          nodeId,
          includeChildren,
        });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error reading node specs: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 9. Manage Spec / Annotation Categories
  server.tool(
    "manage_spec_categories",
    "List, create, update, or remove file-level Spec / Annotation categories via figma.annotations.",
    {
      action: z
        .enum(["LIST", "CREATE", "UPDATE", "DELETE"])
        .default("LIST")
        .describe("Operation to perform on annotation categories"),
      categoryId: z
        .string()
        .optional()
        .describe("Category ID (required for UPDATE and DELETE)"),
      label: z
        .string()
        .optional()
        .describe("Category label name (required for CREATE, optional for UPDATE)"),
      color: SpecCategoryColorSchema
        .optional()
        .default("blue")
        .describe("Category color ('yellow', 'orange', 'red', 'pink', 'violet', 'blue', 'teal', 'green'; case-insensitive)"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("manage_spec_categories", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error managing spec categories: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // ===========================================================================
  // PHASE 3: VISUAL ON-CANVAS SPEC DOCUMENT CARDS
  // ===========================================================================

  // 10. Generate Canvas Spec Card
  server.tool(
    "generate_canvas_spec_card",
    "Create a visual Spec Document Card beside a target node and bind the compiled Markdown to its annotations.",
    {
      targetNodeId: z
        .string()
        .optional()
        .describe("Optional target frame or component ID to document and place the Spec card next to"),
      title: z.string().describe("Title of the Spec document (e.g., 'Sales Module — Technical Spec')"),
      subtitle: z.string().optional().describe("Optional subtitle or version tag (e.g., 'v2.4 // Ready for Dev')"),
      status: z
        .enum(["DRAFT", "IN_REVIEW", "READY_FOR_DEV", "COMPLETED"])
        .optional()
        .default("READY_FOR_DEV")
        .describe("Spec status badge"),
      overview: z
        .string()
        .optional()
        .describe("High-level summary of product intent and user value"),
      sections: coerceJson(
        z.array(
          z.object({
            heading: z.string().describe("Section heading (e.g., 'Behavioral Rules', 'Edge Cases', 'Design Tokens', 'Accessibility')"),
            body: z.string().describe("Markdown or bulleted content for this section"),
          })
        )
      )
        .optional()
        .describe("Structured specification sections"),
      codeSnippet: z
        .string()
        .optional()
        .describe("Optional implementation code snippet or API payload to embed inside the Spec card"),
      autoExtractTargetSpecs: coerceBoolean
        .optional()
        .default(true)
        .describe("If targetNodeId is provided, automatically inspect its dimensions, auto-layout, typography, colors, and motion to include a 'Component Anatomy & Tokens' section"),
      bindToTargetAnnotation: coerceBoolean
        .optional()
        .default(true)
        .describe("Also attach the compiled Markdown to targetNodeId's native annotations and descriptionMarkdown"),
      x: z.number().optional().describe("Optional explicit X position (auto-positioned to the right of targetNodeId if omitted)"),
      y: z.number().optional().describe("Optional explicit Y position"),
      width: z.number().positive().optional().default(520).describe("Width of the Spec card in pixels (default: 520)"),
      parentId: z.string().optional().describe("Optional parent container ID"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("generate_canvas_spec_card", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error generating canvas spec card: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
