import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { sendCommandToFigma } from "../utils/websocket";
import { coerceJson, coerceBoolean } from "../utils/schema-helpers";

/**
 * Animatable property field names supported by Figma Motion
 */
export const MOTION_PROPERTY_FIELDS = [
  "TRANSLATION_X",
  "TRANSLATION_Y",
  "TRANSLATION_XY",
  "ROTATION",
  "OPACITY",
  "SCALE_X",
  "SCALE_Y",
  "SCALE_XY",
  "WIDTH",
  "HEIGHT",
  "CORNER_RADIUS",
  "STROKE_WEIGHT",
  "BORDER_TOP_WEIGHT",
  "BORDER_BOTTOM_WEIGHT",
  "BORDER_LEFT_WEIGHT",
  "BORDER_RIGHT_WEIGHT",
  "STACK_SPACING",
  "STACK_COUNTER_SPACING",
  "STACK_PADDING_LEFT",
  "STACK_PADDING_TOP",
  "STACK_PADDING_RIGHT",
  "STACK_PADDING_BOTTOM",
  "GRID_ROW_GAP",
  "GRID_COLUMN_GAP",
  "RECTANGLE_TOP_LEFT_CORNER_RADIUS",
  "RECTANGLE_TOP_RIGHT_CORNER_RADIUS",
  "RECTANGLE_BOTTOM_LEFT_CORNER_RADIUS",
  "RECTANGLE_BOTTOM_RIGHT_CORNER_RADIUS",
  "PATH_TRIM_START",
  "PATH_TRIM_END",
] as const;

/**
 * Animatable effect field names supported by Figma Motion (EffectKeyframeFieldName)
 */
export const MOTION_EFFECT_FIELDS = [
  "OFFSET_X",
  "OFFSET_Y",
  "RADIUS",
  "SPREAD",
  "COLOR",
  "REFRACTION_RADIUS",
  "SPECULAR_ANGLE",
  "SPECULAR_INTENSITY",
  "CHROMATIC_ABERRATION",
  "SPLAY",
  "REFRACTION_INTENSITY",
  "START_RADIUS",
  "NOISE_SIZE_X",
  "NOISE_SIZE_Y",
  "DENSITY",
  "EFFECT_OPACITY",
  "SECONDARY_COLOR",
] as const;

/**
 * Standard easing preset names supported by Figma Motion
 */
export const MOTION_EASING_PRESETS = [
  "LINEAR",
  "EASE_IN",
  "EASE_OUT",
  "EASE_IN_AND_OUT",
  "EASE_IN_BACK",
  "EASE_OUT_BACK",
  "EASE_IN_AND_OUT_BACK",
  "GENTLE",
  "QUICK",
  "BOUNCY",
  "SLOW",
  "HOLD",
  "CUSTOM_CUBIC_BEZIER",
  "CUSTOM_SPRING",
] as const;

const KeyframeEasingSchema = z.union([
  z.enum(MOTION_EASING_PRESETS),
  z.object({
    type: z.enum(MOTION_EASING_PRESETS).describe("Easing type"),
    easingFunctionCubicBezier: z
      .object({
        x1: z.number().describe("First control point X (0-1)"),
        y1: z.number().describe("First control point Y"),
        x2: z.number().describe("Second control point X (0-1)"),
        y2: z.number().describe("Second control point Y"),
      })
      .optional()
      .describe("Required when type is CUSTOM_CUBIC_BEZIER"),
    easingFunctionSpring: z
      .object({
        bounce: z.number().min(0).max(1).optional().describe("Normalized spring bounce (0 to 1)"),
        mass: z.number().positive().optional().describe("Physical spring mass (auto-converted via physicalSpringToNormalized)"),
        stiffness: z.number().positive().optional().describe("Physical spring stiffness (auto-converted)"),
        damping: z.number().positive().optional().describe("Physical spring damping (auto-converted)"),
      })
      .optional()
      .describe("Required when type is CUSTOM_SPRING"),
  }),
]);

const KeyframeValueSchema = z.union([
  z.number(),
  z.boolean(),
  z.string(),
  z.object({
    r: z.number().min(0).max(1),
    g: z.number().min(0).max(1),
    b: z.number().min(0).max(1),
    a: z.number().min(0).max(1).optional(),
  }),
  z.object({
    type: z.enum([
      "FLOAT",
      "COLOR",
      "BOOL",
      "BOOLEAN",
      "TEXT_DATA",
      "VECTOR",
      "CIRCLE",
      "LINE",
      "CIRCLE_POINT",
      "COLOR_POINT",
    ]),
    value: z.any(),
  }),
]);

const KeyframeFieldSchema = z.union([
  z.string().describe(
    "Property shorthand (e.g., 'TRANSLATION_X', 'OPACITY', 'PATH_TRIM_END', 'EFFECT/0/RADIUS', 'EFFECT/0/prop:<propertyId>', 'FILLS/0', 'STROKES/0')"
  ),
  z.object({
    type: z.literal("INDEXED_ITEM").describe("Native Figma Motion indexed item descriptor"),
    collection: z.enum(["fills", "strokes", "effects"]).describe("Target collection"),
    index: z.number().int().min(0).describe("Zero-based index in the collection"),
    field: z.enum(MOTION_EFFECT_FIELDS).optional().describe("Effect field name (for effects collection)"),
    propertyId: z.string().optional().describe("Shader property-definition ID (for animating shader fills/strokes/effects)"),
  }),
  z.object({
    type: z.enum(["PROPERTY", "PAINT", "EFFECT"]).describe("Target field category (PAINT/EFFECT auto-convert to INDEXED_ITEM)"),
    name: z.string().optional().describe("Field name (e.g., 'TRANSLATION_X', 'OPACITY', 'COLOR', 'RADIUS')"),
    index: z.number().int().min(0).optional().describe("Layer index (for PAINT or EFFECT fields, e.g., 0 for first fill/effect)"),
    propertyId: z.string().optional().describe("Shader property-definition ID when animating shader properties"),
  }),
]);

/**
 * Register Figma Motion tools to the MCP server.
 * Covers all 4 phases:
 *  - Phase 1: Motion Styles & Presets (Built-in & Custom Animation Styles)
 *  - Phase 2: Granular Manual Keyframe Tracks & Timeline Control
 *  - Phase 3: Spring Physics & Easing Helpers
 *  - Phase 4: Multi-Layer Choreography (Staggering) & Animation Inspection
 *
 * @param server - The MCP server instance
 */
export function registerMotionTools(server: McpServer): void {
  // ===========================================================================
  // PHASE 1: MOTION STYLES & PRESETS
  // ===========================================================================

  // 1. Get Motion Styles
  server.tool(
    "get_motion_styles",
    "Retrieve all available built-in Figma Motion animation styles and local custom animation styles in the document, along with the active timeline playhead position.",
    {
      includeBuiltIn: coerceBoolean.optional().default(true).describe("Include built-in Figma Motion preset styles"),
      includeCustom: coerceBoolean.optional().default(true).describe("Include local custom animation styles defined in the file"),
    },
    async ({ includeBuiltIn = true, includeCustom = true }) => {
      try {
        const result = await sendCommandToFigma("get_motion_styles", {
          includeBuiltIn,
          includeCustom,
        });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error getting motion styles: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 2. Apply Animation Style
  server.tool(
    "apply_animation_style",
    "Apply a built-in Figma Motion style or a custom animation style to one or more nodes, with optional duration and timeline offset.",
    {
      nodeId: z
        .union([z.string(), coerceJson(z.array(z.string()))])
        .describe("The ID of the target node (or array of node IDs to apply to multiple nodes)"),
      styleId: z.string().describe("The ID of the built-in Figma animation style or local custom animation style"),
      type: z
        .enum(["FIGMA", "CUSTOM"])
        .optional()
        .describe("Style source type ('FIGMA' for built-in presets, 'CUSTOM' for custom styles). Auto-detected if omitted."),
      duration: z.number().positive().optional().describe("Animation duration in seconds (e.g., 0.4)"),
      timelineOffset: z.number().min(0).optional().describe("Start offset / delay on the timeline in seconds (e.g., 0.1)"),
      easing: coerceJson(KeyframeEasingSchema).optional().describe("Optional easing override"),
      props: coerceJson(z.record(z.any())).optional().describe("Optional style configuration props for FIGMA built-in styles (e.g., { direction: 'right', distance: 120 })"),
      autoExtendTimeline: coerceBoolean
        .optional()
        .default(true)
        .describe("Auto-extend timeline duration"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("apply_animation_style", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error applying animation style: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 3. Remove Animation Style
  server.tool(
    "remove_animation_style",
    "Remove a specific applied Motion animation style (or all applied animation styles if styleId is omitted) from a node.",
    {
      nodeId: z.string().describe("The ID of the node"),
      styleId: z
        .string()
        .optional()
        .describe("The ID of the animation style to remove. If omitted, removes all applied animation styles on the node."),
    },
    async ({ nodeId, styleId }) => {
      try {
        const result = await sendCommandToFigma("remove_animation_style", { nodeId, styleId });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error removing animation style: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 4. Create Custom Motion Style
  server.tool(
    "create_custom_motion_style",
    "Create a reusable local Custom Animation Style in Figma and optionally populate it with an ordered list of built-in animation entries.",
    {
      name: z.string().describe("Name for the custom animation style (e.g., 'Brand/Card Entrance' or 'Micro/Button Pop')"),
      description: z.string().optional().describe("Optional description for the custom animation style"),
      entries: coerceJson(
        z.array(
          z.object({
            definitionStyleId: z
              .string()
              .describe("The styleId of a built-in Figma animation definition (from get_motion_styles)"),
            duration: z.union([z.number(), z.string()]).optional().describe("Duration for this entry (e.g., 0.4 or '0.4s')"),
            timelineOffset: z.number().min(0).optional().describe("Offset in seconds"),
            easing: z.any().optional().describe("Easing configuration for this entry"),
            props: z.record(z.any()).optional().describe("Additional entry configuration properties"),
          })
        )
      )
        .optional()
        .describe("Optional array of built-in animation entries to compose into this custom style"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("create_custom_motion_style", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error creating custom motion style: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 5. Update Custom Motion Style
  server.tool(
    "update_custom_motion_style",
    "Modify an existing local Custom Animation Style by renaming it, adding new animation entries, removing entries by ID, or reordering it.",
    {
      customStyleId: z.string().describe("The ID of the local CustomAnimationStyle to modify"),
      name: z.string().optional().describe("Optional new name for the custom animation style"),
      description: z.string().optional().describe("Optional new description"),
      addEntries: coerceJson(
        z.array(
          z.object({
            definitionStyleId: z.string().describe("Built-in Figma animation definition styleId"),
            duration: z.union([z.number(), z.string()]).optional().describe("Duration (e.g., 0.4 or '0.4s')"),
            timelineOffset: z.number().min(0).optional().describe("Offset in seconds"),
            easing: z.any().optional().describe("Easing configuration"),
            props: z.record(z.any()).optional().describe("Additional entry configuration properties"),
          })
        )
      )
        .optional()
        .describe("Animation entries to append to the custom style"),
      removeEntryIds: coerceJson(z.array(z.string()))
        .optional()
        .describe("Array of animation entry IDs to remove from the custom style"),
      moveAfterStyleId: z
        .string()
        .nullable()
        .optional()
        .describe("Optional ID of another custom animation style to reorder this style after (or null to move to start)"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("update_custom_motion_style", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error updating custom motion style: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // ===========================================================================
  // PHASE 2: GRANULAR MANUAL KEYFRAME TRACKS & TIMELINES
  // ===========================================================================

  // 6. Apply Manual Keyframe Track
  server.tool(
    "apply_keyframe_track",
    "Apply or replace a manual Motion keyframe track on a node for any animatable property (position, scale, rotation, opacity, size, corner radius, auto-layout spacing/padding), paint layer, or visual effect.",
    {
      nodeId: z.string().describe("The ID of the target node to animate"),
      field: coerceJson(KeyframeFieldSchema).describe(
        "The field to animate. Can be a property name string (e.g., 'TRANSLATION_X', 'TRANSLATION_Y', 'OPACITY', 'ROTATION', 'SCALE_X', 'SCALE_Y', 'WIDTH', 'HEIGHT', 'CORNER_RADIUS', 'STACK_SPACING') or an object { type: 'PROPERTY' | 'PAINT' | 'EFFECT', name: string, index?: number }"
      ),
      baseValue: coerceJson(KeyframeValueSchema)
        .optional()
        .describe(
          "Optional initial/base value before keyframes apply. If omitted, Figma derives it from the node's current state."
        ),
      keyframes: coerceJson(
        z.array(
          z.object({
            timelinePosition: z.number().min(0).describe("Time position on the timeline in seconds (e.g., 0, 0.3, 1.0)"),
            value: KeyframeValueSchema.describe(
              "Value at this keyframe. Can be a number (e.g., 120), color {r,g,b,a}, boolean, or typed { type: 'FLOAT' | 'COLOR' | 'BOOLEAN', value }"
            ),
            easing: KeyframeEasingSchema.optional().describe(
              "Easing function interpolating from the previous keyframe to this keyframe (e.g., 'EASE_OUT', 'BOUNCY', or { type: 'CUSTOM_CUBIC_BEZIER', easingFunctionCubicBezier: { x1, y1, x2, y2 } } or { type: 'CUSTOM_SPRING', easingFunctionSpring: { bounce: 0.4 } }). Defaults to 'EASE_IN_AND_OUT'."
            ),
          })
        )
      ).describe("Ordered array of keyframes along the timeline"),
      autoExtendTimeline: coerceBoolean
        .optional()
        .default(true)
        .describe("Automatically extend the node's timeline duration if the last keyframe exceeds the current duration"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("apply_keyframe_track", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error applying keyframe track: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 7. Remove Manual Keyframe Track
  server.tool(
    "remove_keyframe_track",
    "Remove a manual Motion keyframe track from a specific property, paint, or effect field on a node (or pass field='ALL' to remove all manual keyframe tracks on the node).",
    {
      nodeId: z.string().describe("The ID of the node"),
      field: coerceJson(KeyframeFieldSchema).describe(
        "The field to remove (e.g., 'TRANSLATION_X', 'OPACITY', { type: 'PROPERTY', name: 'ROTATION' }, or 'ALL' to clear all manual tracks)"
      ),
    },
    async ({ nodeId, field }) => {
      try {
        const result = await sendCommandToFigma("remove_keyframe_track", { nodeId, field });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error removing keyframe track: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 8. Set Timeline Duration
  server.tool(
    "set_timeline_duration",
    "Set or update the duration (in seconds) of a Motion timeline containing a node.",
    {
      nodeId: z.string().describe("The ID of the node belonging to the timeline"),
      durationSeconds: z.number().positive().describe("New timeline duration in seconds (e.g., 1.5, 3.0)"),
      timelineId: z
        .string()
        .optional()
        .describe("Optional specific timeline ID. If omitted, updates all timelines containing the node."),
    },
    async ({ nodeId, durationSeconds, timelineId }) => {
      try {
        const result = await sendCommandToFigma("set_timeline_duration", {
          nodeId,
          durationSeconds,
          timelineId,
        });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error setting timeline duration: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // ===========================================================================
  // PHASE 3: SPRING PHYSICS & EASING HELPERS
  // ===========================================================================

  // 9. Calculate Spring Curve
  server.tool(
    "calculate_spring_curve",
    "Convert physical spring parameters (mass, stiffness, damping) into Figma Motion's normalized bounce value (0 to 1) using figma.motion.physicalSpringToNormalized, and return a ready-to-use CUSTOM_SPRING easing object.",
    {
      mass: z.number().positive().default(1).describe("Spring mass (default: 1)"),
      stiffness: z.number().positive().default(100).describe("Spring stiffness (default: 100)"),
      damping: z.number().positive().default(10).describe("Spring damping ratio/coefficient (default: 10)"),
    },
    async ({ mass = 1, stiffness = 100, damping = 10 }) => {
      try {
        const result = await sendCommandToFigma("calculate_spring_curve", {
          mass,
          stiffness,
          damping,
        });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error calculating spring curve: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 10. Apply Spring Animation
  server.tool(
    "apply_spring_animation",
    "High-level tool to animate one or more properties on a node using natural spring physics (CUSTOM_SPRING). Automatically computes normalized spring bounce from physical parameters (mass, stiffness, damping) or direct bounce (0-1).",
    {
      nodeId: z.string().describe("The ID of the target node to animate"),
      tracks: coerceJson(
        z.array(
          z.object({
            field: KeyframeFieldSchema.describe("Property name (e.g., 'TRANSLATION_Y', 'SCALE_X', 'OPACITY', 'ROTATION')"),
            fromValue: KeyframeValueSchema.describe("Starting value at startTime"),
            toValue: KeyframeValueSchema.describe("Target value at startTime + duration"),
            startTime: z.number().min(0).optional().describe("Override start time in seconds for this track"),
            duration: z.number().positive().optional().describe("Override duration in seconds for this track"),
          })
        )
      ).describe("Array of property tracks to animate with the spring curve"),
      spring: coerceJson(
        z.object({
          bounce: z.number().min(0).max(1).optional().describe("Direct normalized bounce (0 to 1). If omitted, calculated from mass/stiffness/damping."),
          mass: z.number().positive().optional().default(1).describe("Physical spring mass (default: 1)"),
          stiffness: z.number().positive().optional().default(120).describe("Physical spring stiffness (default: 120)"),
          damping: z.number().positive().optional().default(12).describe("Physical spring damping (default: 12)"),
        })
      )
        .optional()
        .describe("Spring physics configuration"),
      startTime: z.number().min(0).optional().default(0).describe("Default start time on the timeline in seconds (default: 0)"),
      duration: z.number().positive().optional().default(0.5).describe("Default duration in seconds (default: 0.5)"),
      autoExtendTimeline: coerceBoolean.optional().default(true).describe("Automatically extend timeline duration"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("apply_spring_animation", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error applying spring animation: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // ===========================================================================
  // PHASE 4: MULTI-LAYER CHOREOGRAPHY & INSPECTION
  // ===========================================================================

  // 11. Stagger Children Animation
  server.tool(
    "stagger_children_animation",
    "Choreograph staggered animations across child layers or explicit nodeIds using a Motion style or keyframe tracks.",
    {
      parentNodeId: z
        .string()
        .optional()
        .describe("The ID of the parent container whose direct children will be animated in sequence"),
      nodeIds: coerceJson(z.array(z.string()))
        .optional()
        .describe("Optional explicit array of node IDs to stagger (used instead of parentNodeId's children if provided)"),
      order: z
        .enum(["FORWARD", "REVERSE", "TOP_TO_BOTTOM", "LEFT_TO_RIGHT", "CENTER_OUT"])
        .optional()
        .default("FORWARD")
        .describe("Order in which children are staggered (default: 'FORWARD')"),
      staggerDelay: z
        .number()
        .min(0)
        .default(0.06)
        .describe("Stagger delay between children in seconds (default: 0.06)"),
      initialDelay: z
        .number()
        .min(0)
        .optional()
        .default(0)
        .describe("Initial start offset in seconds (default: 0)"),
      duration: z
        .number()
        .positive()
        .optional()
        .default(0.4)
        .describe("Per-child duration in seconds (default: 0.4)"),
      styleId: z
        .string()
        .optional()
        .describe("Optional Motion styleId (built-in or custom) to apply to each child with staggered timelineOffset"),
      styleType: z
        .enum(["FIGMA", "CUSTOM"])
        .optional()
        .describe("Optional style type when using styleId"),
      tracks: coerceJson(
        z.array(
          z.object({
            field: KeyframeFieldSchema.describe("Property name (e.g., 'OPACITY', 'TRANSLATION_Y', 'SCALE_X')"),
            fromValue: KeyframeValueSchema.describe("Value at child's start time"),
            toValue: KeyframeValueSchema.describe("Value at child's end time"),
            easing: KeyframeEasingSchema.optional().describe("Easing curve for this track (default: 'EASE_OUT')"),
            holdInitialValueFromZero: coerceBoolean
              .optional()
              .default(true)
              .describe("If true and child starts after 0s, inserts a keyframe at 0s holding fromValue until the child's staggered start time"),
          })
        )
      )
        .optional()
        .describe(
          "Optional array of manual keyframe tracks to apply to each child (e.g., [{ field: 'OPACITY', fromValue: 0, toValue: 1 }, { field: 'TRANSLATION_Y', fromValue: 24, toValue: 0 }])"
        ),
      autoExtendTimeline: coerceBoolean.optional().default(true).describe("Auto-extend timeline duration"),
    },
    async (params) => {
      try {
        const result = await sendCommandToFigma("stagger_children_animation", params);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error staggering children animation: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 12. Get Node Animations (Inspection & Dev Mode Handoff)
  server.tool(
    "get_node_animations",
    "Inspect Figma Motion timelines, styles, keyframe tracks, and optional CSS/Motion dev specs on a node.",
    {
      nodeId: z.string().describe("Node ID"),
      includeChildren: coerceBoolean
        .optional()
        .default(false)
        .describe("Include direct children"),
      generateCodeSpecs: coerceBoolean
        .optional()
        .default(true)
        .describe("Include CSS & Motion dev specs"),
    },
    async ({ nodeId, includeChildren = false, generateCodeSpecs = true }) => {
      try {
        const result = await sendCommandToFigma("get_node_animations", {
          nodeId,
          includeChildren,
          generateCodeSpecs,
        });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error inspecting node animations: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  // 13. Clear Node Animations
  server.tool(
    "clear_node_animations",
    "Remove all Motion animation styles and keyframe tracks from a node (optionally recursive).",
    {
      nodeId: z.string().describe("Node ID"),
      recursive: coerceBoolean
        .optional()
        .default(false)
        .describe("Also clear descendant nodes"),
    },
    async ({ nodeId, recursive = false }) => {
      try {
        const result = await sendCommandToFigma("clear_node_animations", {
          nodeId,
          recursive,
        });
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error clearing node animations: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
